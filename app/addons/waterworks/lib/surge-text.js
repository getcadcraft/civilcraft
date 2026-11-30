/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: DOM-free engine */
/**
 * surge-text.js — the text form of a water-hammer run (0.12 WN.10): the line grammar the panel's boxes use, and the CSV writers.
 *
 *   parseSurge(text) → { events, devices, errors: [{ line, text }] }     one command per line; `;` starts a comment; numbers in project units
 *     VALVE NODE <id> CLOSE OVER <s> [AT <s>]                      the end valve of a line that discharges to the air (flow ∝ opening · √head)
 *     VALVE NODE <id> CURVE <t:τ> <t:τ> …                          a typed closure curve, τ = effective flow-area ratio, 1 open, 0 shut
 *     VALVE PIPE <id> [A|B] CLOSE OVER <s> [AT <s>] [K <loss>]     a valve inside the line at the pipe's end (default B, the downstream end)
 *     PUMP <id> TRIP AT <s> INERTIA <I> [RPM <n>] [EFF <e>]        power failure: the speed falls by the pump's inertia (kg·m², or lb·ft² in ft projects)
 *     PUMP <id> START AT <s> RAMP <s> [RPM <n>]                    the pump speeds up from rest over the ramp
 *     DEMAND NODE <id> TO <fraction> AT <s> OVER <s>               a junction's demand changes to a fraction of its steady value
 *     TANK NODE <id> AREA <a> ORIFICE <d> [CD <c>] [ONEWAY] [TOP <head>] [BOTTOM <head>]           open surge tank / standpipe
 *     CHAMBER NODE <id> VOLUME <v> ORIFICE <d> [TOTAL <v>] [GAMMA <m>] [CDIN <c>] [CDOUT <c>] [ELEV <z>]     air chamber
 *     AIRVALVE NODE <id> INFLOW <d> [OUTFLOW <d>] [CD <c>]         air valve
 *     RELIEF NODE <id> SET <pressure> DIAMETER <d> [CD <c>] [OPEN <s>] [CLOSE <s>]                 relief valve to the atmosphere
 *   surgeCsv(result) → CSV text (nodes, then every pipe's envelope along its length, then the time series)
 */
import { toCsv } from './report.js';

const NUM = /^-?\d*\.?\d+(?:e[-+]?\d+)?$/i;
export function parseSurge(text) {
  const events = [], devices = [], errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line) return;
    const tk = line.split(/\s+/), up = tk.map((x) => x.toUpperCase());
    const at = (k) => up.indexOf(k);
    const val = (k) => { const j = at(k); return j >= 0 && NUM.test(tk[j + 1] || '') ? Number(tk[j + 1]) : null; };
    const id = (k) => { const j = at(k); return j >= 0 && tk[j + 1] ? tk[j + 1] : null; };
    const bad = () => errors.push({ line: i + 1, text: raw.trim() });
    const need = (...vs) => vs.every((v) => v != null);
    const cmd = up[0];
    if (cmd === 'VALVE') {
      const node = id('NODE'), pipe = id('PIPE');
      if (!node && !pipe) return bad();
      const e = { type: 'valve' };
      if (node) e.node = node; else { e.pipe = pipe; const j = at('PIPE'); const en = (up[j + 2] || ''); e.end = en === 'A' ? 'a' : 'b'; const k = val('K'); if (k != null) e.k = k; }
      if (at('CURVE') >= 0) {
        const pts = tk.slice(at('CURVE') + 1).map((x) => x.split(':').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
        if (pts.length < 2) return bad();
        e.curve = pts;
      } else { const o = val('OVER'); if (o == null || !(o >= 0) || at('CLOSE') < 0) return bad(); e.closeTime = o; e.at = val('AT') ?? 0; if (!(o > 0)) { e.curve = [[e.at, 1], [e.at + 1e-9, 0]]; } }
      return events.push(e);
    }
    if (cmd === 'PUMP') {
      const pump = tk[1];
      if (!pump || at('TRIP') < 0 && at('START') < 0) return bad();
      if (at('TRIP') >= 0) { const I = val('INERTIA'), t = val('AT'); if (!need(I, t) || !(I > 0)) return bad(); return events.push({ type: 'pumpTrip', pump, at: t, inertia: I, rpm: val('RPM') ?? undefined, eff: val('EFF') ?? undefined }); }
      const t = val('AT'), r = val('RAMP'); if (!need(t, r)) return bad();
      return events.push({ type: 'pumpStart', pump, at: t, ramp: r, rpm: val('RPM') ?? undefined });
    }
    if (cmd === 'DEMAND') { const node = id('NODE'), to = val('TO'), t = val('AT'), o = val('OVER'); if (!node || !need(to, t, o)) return bad(); return events.push({ type: 'demand', node, to, at: t, over: o }); }
    const node = id('NODE');
    if (!node) return bad();
    if (cmd === 'TANK') { const a = val('AREA'), o = val('ORIFICE'); if (!need(a, o)) return bad(); return devices.push({ type: 'tank', node, area: a, orifice: o, cd: val('CD') ?? undefined, oneWay: at('ONEWAY') >= 0, top: val('TOP') ?? undefined, bottom: val('BOTTOM') ?? undefined }); }
    if (cmd === 'CHAMBER') { const v = val('VOLUME'), o = val('ORIFICE'); if (!need(v, o)) return bad(); return devices.push({ type: 'chamber', node, volume: v, orifice: o, total: val('TOTAL') ?? undefined, gamma: val('GAMMA') ?? undefined, cdIn: val('CDIN') ?? undefined, cdOut: val('CDOUT') ?? undefined, elev: val('ELEV') ?? undefined }); }
    if (cmd === 'AIRVALVE') { const d = val('INFLOW'); if (d == null) return bad(); return devices.push({ type: 'airvalve', node, inflow: d, outflow: val('OUTFLOW') ?? undefined, cd: val('CD') ?? undefined }); }
    if (cmd === 'RELIEF') { const s = val('SET'), d = val('DIAMETER'); if (!need(s, d)) return bad(); return devices.push({ type: 'relief', node, set: s, diameter: d, cd: val('CD') ?? undefined, openTime: val('OPEN') ?? 0, closeTime: val('CLOSE') ?? 0 }); }
    bad();
  });
  return { events, devices, errors };
}

/** The result as CSV: a node table, the envelope along every pipe, then the time series of the chosen nodes. */
export function surgeCsv(res) {
  const hu = res.headUnit, pu = res.pressureUnit;
  const nodes = toCsv(['Node', 'Kind', `Steady head (${hu})`, `Maximum head (${hu})`, `Minimum head (${hu})`, `Steady pressure (${pu})`, `Maximum pressure (${pu})`, `Minimum pressure (${pu})`, 'Time of maximum (s)', 'Time of minimum (s)', 'At vapour pressure (s)', 'Vapour cavity, largest volume'],
    Object.values(res.nodes).map((n) => [n.id, n.kind, n.steadyHead, n.maxHead, n.minHead, n.steadyPressure, n.maxPressure, n.minPressure, n.tMax, n.tMin, n.vapourTime, n.cavityVolume]));
  const pipeRows = [];
  for (const p of Object.values(res.pipes)) p.x.forEach((x, i) => pipeRows.push([p.id, x, p.maxHead[i], p.minHead[i], p.maxPressure[i], p.minPressure[i]]));
  const pipes = toCsv(['Pipe', `Distance from the first node (${hu})`, `Maximum head (${hu})`, `Minimum head (${hu})`, `Maximum pressure (${pu})`, `Minimum pressure (${pu})`], pipeRows);
  const ids = Object.keys(res.series.nodes), pids = Object.keys(res.series.pumps);
  const head = ['Time (s)', ...ids.flatMap((id) => [`Head at ${id} (${hu})`, `Pressure at ${id} (${pu})`]), ...pids.flatMap((id) => [`Pump ${id} speed (fraction)`, `Pump ${id} flow (${res.flowUnit})`])];
  const rows = res.series.t.map((t, k) => [t, ...ids.flatMap((id) => [res.series.nodes[id].head[k], res.series.nodes[id].pressure[k]]), ...pids.flatMap((id) => [res.series.pumps[id].speed[k], res.series.pumps[id].flow[k]])]);
  const note = toCsv(['Calculation aid, an engineer checks every figure. Method of characteristics, quasi-steady friction, column separation as discrete vapour cavities only.'], []);
  return note + '\r\n' + nodes + '\r\n' + pipes + '\r\n' + toCsv(head, rows);
}

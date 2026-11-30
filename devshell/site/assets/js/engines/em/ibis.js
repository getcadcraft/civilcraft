/* SPDX-License-Identifier: Apache-2.0 */

import { msg } from './messages.js';
/**
 * ibis.js — reads IBIS buffer files (.ibs) and makes a first signal-integrity check of one driver on one line (0.12 EC.7). Own code, DOM-free.
 *
 * The file format is the public IBIS specification of the IBIS Open Forum (ibis.org; "I/O Buffer Information Specification", versions 2.1 to 7.x):
 * bracketed keywords, typ / min / max columns, "NA" for no data, comment character "|" (changed by [Comment Char]). The keyword set read here was
 * written from the published format as remembered and NOT re-read against the specification text in this round, and no maker's file was tried:
 * every keyword that is not read is counted in `skipped`, never guessed.
 *
 * Read: [IBIS Ver] [File Name] [Component] [Manufacturer] [Package] (R_pkg L_pkg C_pkg) [Pin] [Model] with Model_type, Polarity, C_comp, Vinl,
 * Vinh, Vmeas, Cref, Rref, Vref; [Voltage Range]; the four I-V tables [Pulldown] [Pullup] [GND Clamp] [POWER Clamp]; [Ramp] (dV/dt_r, dV/dt_f,
 * R_load); [Rising Waveform] / [Falling Waveform] with their fixture lines (kept as data; the check below uses the ramp, not these tables).
 * Not read: [Model Selector] choices beyond their names, [Submodel], [Driver Schedule], [External Model], algorithmic models (AMI),
 * [Test Data], package models (.pkg), electrical board descriptions (.ebd), [Diff Pin] pairing.
 *
 * lineCheck(): one driver, one lossless line (Z0, delay), one receiver. The method is Bergeron's (the method of characteristics on a lossless
 * line: Bergeron 1949; in signal-integrity texts as the lattice or bounce diagram with a nonlinear source, for example Hall, Hall and McCall,
 * High-Speed Digital System Design, 2000, ch. 2; cited from memory). The driver is its static I-V curves (pull-up and pull-down plus both clamps),
 * blended over the ramp time from the [Ramp] numbers; its die capacitance C_comp loads the pad. A first check, an aid: not a sign-off simulation.
 */

const SUFFIX = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12 };
/** An IBIS number: "5.0pF", "50m", "3.3V", "1.2n", "NA" → NaN. The scale letter is case sensitive (m = milli, M = mega). */
export function ibisNumber(s) {
  if (s === undefined || s === null) return NaN;
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)([fpnumkMGT])?[A-Za-z/]*$/.exec(String(s).trim());
  if (!m) return NaN;
  return parseFloat(m[1]) * (m[2] ? SUFFIX[m[2]] : 1);
}
const corner3 = (tk) => ({ typ: ibisNumber(tk[0]), min: ibisNumber(tk[1]), max: ibisNumber(tk[2]) });
const key = (s) => s.toLowerCase().replace(/[\s_]+/g, ' ').trim();

export function parseIbis(text) {
  const out = { version: '', fileName: '', components: [], models: {}, selectors: {}, skipped: {}, problems: [] };
  let cc = '|', kw = '', comp = null, model = null, table = null, wave = null, pinCols = null;
  const lines = String(text).split(/\r?\n/);
  if (lines.length > 400000) { out.problems.push(msg('ccem.ibis.too_many_lines')); return out; }
  lines.forEach((raw, idx) => {
    const ci = raw.indexOf(cc), line = (ci >= 0 ? raw.slice(0, ci) : raw).trim();
    if (!line) return;
    const km = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
    if (km) {
      kw = key(km[1]); const rest = km[2].trim(); table = null; wave = null;
      switch (kw) {
        case 'ibis ver': out.version = rest; break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'file name': out.fileName = rest; break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'comment char': { const m = /^(\S)_char/i.exec(rest); if (m) cc = m[1]; break; }   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'component': comp = { name: rest, manufacturer: '', package: {}, pins: [] }; out.components.push(comp); model = null; break;
        case 'manufacturer': if (comp) comp.manufacturer = rest; break;
        case 'package': break;
        case 'pin': pinCols = rest.toLowerCase().split(/\s+/); break;
        case 'model': model = { name: rest, type: '', polarity: '', cComp: {}, voltageRange: {}, pulldown: [], pullup: [], gndClamp: [], powerClamp: [], ramp: {}, rising: [], falling: [] }; out.models[rest] = model; break;
        case 'model selector': out.selectors[rest] = []; model = null; break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'voltage range': if (model) model.voltageRange = corner3(rest.split(/\s+/)); break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'pullup reference': if (model) model.pullupRef = corner3(rest.split(/\s+/)); break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'pulldown reference': if (model) model.pulldownRef = corner3(rest.split(/\s+/)); break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'pulldown': case 'pullup': case 'gnd clamp': case 'power clamp': if (model) table = model[{ pulldown: 'pulldown', pullup: 'pullup', 'gnd clamp': 'gndClamp', 'power clamp': 'powerClamp' }[kw]]; break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'ramp': break;
        case 'rising waveform': case 'falling waveform': if (model) { wave = { fixture: {}, table: [] }; model[kw.startsWith('rising') ? 'rising' : 'falling'].push(wave); } break;   // i18n-ignore: IBIS keyword names (file-format tokens)
        case 'end': break;
        default: out.skipped[kw] = (out.skipped[kw] || 0) + 1; kw = 'skip:' + kw;
      }
      return;
    }
    const tk = line.split(/\s+/);
    if (kw === 'package' && comp) { const k = tk[0].toLowerCase(); if (/^[rlc]_pkg$/.test(k)) comp.package[k[0].toUpperCase()] = corner3(tk.slice(1)); return; }
    if (kw === 'pin' && comp) { const p = { pin: tk[0], signal: tk[1] || '', model: tk[2] || '' }; (pinCols || []).slice(3).forEach((c, i) => { const v = ibisNumber(tk[3 + i]); if (Number.isFinite(v)) p[c.replace(/_pin$/, '')] = v; }); comp.pins.push(p); return; }
    if (kw === 'model selector') { const names = Object.keys(out.selectors); if (names.length) out.selectors[names[names.length - 1]].push(tk[0]); return; }   // i18n-ignore: IBIS keyword names (file-format tokens)
    if (!model) return;
    if (kw === 'model') {
      const k = tk[0].toLowerCase(), eq = line.replace(/\s*=\s*/, ' ').split(/\s+/);
      if (k === 'model_type') model.type = tk[1] || ''; else if (k === 'polarity') model.polarity = tk[1] || '';
      else if (k === 'c_comp') model.cComp = corner3(tk.slice(1));
      else if (['vinl', 'vinh', 'vmeas', 'cref', 'rref', 'vref'].includes(eq[0].toLowerCase())) model[eq[0].toLowerCase()] = ibisNumber(eq[1]);
      return;
    }
    if (table) { const v = ibisNumber(tk[0]); if (Number.isFinite(v)) table.push({ v, ...{ typ: ibisNumber(tk[1]), min: ibisNumber(tk[2]), max: ibisNumber(tk[3]) } }); else out.problems.push(msg('ccem.ibis.not_table_row', { line: idx + 1 })); return; }
    if (kw === 'ramp') {
      const k = tk[0].toLowerCase(), frac = (s) => { const p = String(s || '').split('/'); return { dv: ibisNumber(p[0]), dt: ibisNumber(p[1]) }; };
      if (k === 'dv/dt_r' || k === 'dv/dt_f') model.ramp[k.endsWith('r') ? 'rise' : 'fall'] = { typ: frac(tk[1]), min: frac(tk[2]), max: frac(tk[3]) };
      else if (k === 'r_load') model.ramp.rLoad = ibisNumber(line.replace(/\s*=\s*/, ' ').split(/\s+/)[1]);
      return;
    }
    if (wave) {
      const eq = line.replace(/\s*=\s*/, ' ').split(/\s+/);
      if (/^[a-z_]+$/i.test(eq[0]) && Number.isNaN(ibisNumber(eq[0]))) wave.fixture[eq[0].toLowerCase()] = ibisNumber(eq[1]);
      else { const t = ibisNumber(tk[0]); if (Number.isFinite(t)) wave.table.push({ t, typ: ibisNumber(tk[1]), min: ibisNumber(tk[2]), max: ibisNumber(tk[3]) }); }
    }
  });
  for (const m of Object.values(out.models)) for (const k of ['pulldown', 'pullup', 'gndClamp', 'powerClamp']) m[k].sort((a, b) => a.v - b.v);
  if (!out.version) out.problems.push(msg('ccem.ibis.no_version'));
  if (!Object.keys(out.models).length) out.problems.push(msg('ccem.ibis.no_model'));
  return out;
}

/** Current of a table at voltage v for a corner; a missing corner value falls back to typ; outside the table the end segment is continued. */
export function tableCurrent(table, v, corner = 'typ') {
  const pts = table.map((r) => [r.v, Number.isFinite(r[corner]) ? r[corner] : r.typ]).filter((p) => Number.isFinite(p[1]));
  if (!pts.length) return 0;
  if (pts.length === 1) return pts[0][1];
  let k = 1; while (k < pts.length - 1 && v > pts[k][0]) k++;
  return pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * (v - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0]);
}

/**
 * The current INTO the pad from the line side... (returned as the current the buffer pulls out of the pad node, IBIS sign: into the pin is positive)
 * at pad voltage v, for drive state k (0 = driving low, 1 = driving high; between = the ramp blend). Pull-up and power-clamp tables are
 * referenced to the supply (their table voltage is vcc − v), as the format defines.
 */
export function bufferCurrent(model, v, k, vcc, corner = 'typ') {
  const pd = model.pulldown.length ? tableCurrent(model.pulldown, v, corner) : 0, pu = model.pullup.length ? tableCurrent(model.pullup, vcc - v, corner) : 0;
  const gc = model.gndClamp.length ? tableCurrent(model.gndClamp, v, corner) : 0, pc = model.powerClamp.length ? tableCurrent(model.powerClamp, vcc - v, corner) : 0;
  return (1 - k) * pd + k * pu + gc + pc;
}

/** Output resistance of the driver in a state: the slope of its I-V curve around the pad voltage v (a chord of ±dv). */
export function driverResistance(model, state, vcc, corner = 'typ', v = vcc / 2, dv = Math.max(vcc * 0.05, 1e-3)) {
  const k = state === 'high' ? 1 : 0, di = bufferCurrent(model, v + dv, k, vcc, corner) - bufferCurrent(model, v - dv, k, vcc, corner);
  return di !== 0 ? 2 * dv / di : Infinity;
}

/**
 * One edge on a line. opts: { z0, td (one-way delay, s), edge 'rise' | 'fall', corner, vcc (default: the model's voltage range), rSeries = 0 (at the
 * driver), rLoad (to ground; Infinity = open), cLoad = 0 (receiver input capacitance, F), tstop (default 12 td + ramp), steps = 40 (time steps per td) }.
 * → { t[], vDriver[] (at the line input, after the series resistor), vReceiver[], vStart, vEnd, launch (first step at the line input), rDriver (ohms),
 *     ramp (s, 0 to 100 %), overshoot, undershoot (V beyond the final rails), ringback (V the receiver falls back after its first peak),
 *     thresholdTime (s, first crossing of vinh / vinl at the receiver, null when never), crossings (how many times it crosses that threshold),
 *     longLine (true when the ramp is shorter than the round trip), rSeriesSuggested (z0 − rDriver, never below 0), notes: [codes] }
 */
export function lineCheck(model, opts = {}) {
  const corner = opts.corner || 'typ', pick = (c) => (c && Number.isFinite(c[corner]) ? c[corner] : c ? c.typ : NaN);
  const vcc = opts.vcc ?? pick(model.voltageRange), z0 = opts.z0 ?? 50, td = opts.td ?? 1e-9, edge = opts.edge === 'fall' ? 'fall' : 'rise', rs = opts.rSeries || 0;
  const rLoad = opts.rLoad > 0 ? opts.rLoad : Infinity, cLoad = opts.cLoad > 0 ? opts.cLoad : 0, notes = [];
  if (!(vcc > 0)) return { ok: false, notes: ['novcc'] };
  if (!model.pulldown.length && !model.pullup.length) return { ok: false, notes: ['notables'] };
  const rampOf = () => { const r = model.ramp[edge]; const c = r && (Number.isFinite(r[corner].dv) && Number.isFinite(r[corner].dt) ? r[corner] : r.typ); if (!c || !(c.dv > 0) || !(c.dt > 0)) { notes.push('noramp'); return 0; } return c.dt / 0.6 * (opts.rampScale ?? 1); }; // dV/dt is given over 20 % to 80 %: the full swing takes dt / 0.6
  const ramp = opts.ramp ?? rampOf(), cComp = Number.isFinite(pick(model.cComp)) ? pick(model.cComp) : 0;
  const n = Math.max(4, Math.round(opts.steps || 40)), dt = td / n, tstop = opts.tstop ?? 12 * td + ramp, N = Math.ceil(tstop / dt);
  const bisect = (f, lo, hi) => { let flo = f(lo); for (let i = 0; i < 200 && hi - lo > 1e-12; i++) { const mid = 0.5 * (lo + hi), fm = f(mid); if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid; } return 0.5 * (lo + hi); };
  // DC start and end: the buffer against the load through the line (a short at DC)
  const dc = (k) => bisect((v) => bufferCurrent(model, v, k, vcc, corner) + (Number.isFinite(rLoad) ? (v - 0) / (rLoad + rs) : 0), -vcc, 2 * vcc);
  const k0 = edge === 'rise' ? 0 : 1, k1 = 1 - k0, vpad0 = dc(k0), vpad1 = dc(k1);
  const div = Number.isFinite(rLoad) ? rLoad / (rLoad + rs) : 1, vStart = vpad0 * div, vEnd = vpad1 * div;
  // waves: a[] travels driver → receiver, b[] receiver → driver; history rings of one delay
  const fw = new Float64Array(n).fill(vStart / 2 + (Number.isFinite(rLoad) ? vStart / rLoad * z0 / 2 : 0)), bw = new Float64Array(n).fill(vStart / 2 - (Number.isFinite(rLoad) ? vStart / rLoad * z0 / 2 : 0));
  const t = [], vd = [], vr = []; let vpad = vpad0, vrx = vStart, launch = null;
  for (let s = 0; s <= N; s++) {
    const time = s * dt, k = ramp > 0 ? Math.min(1, Math.max(0, time / ramp)) : (s > 0 ? 1 : 0), kk = k0 + (k1 - k0) * k, slot = s % n;
    const bIn = bw[slot], aIn = fw[slot]; // waves launched one delay ago, arriving now
    // driver end: pad node with C_comp; current into the line i = (vline − 2 b)/z0, vline = vpad − rs·i  →  i = (vpad − 2 b)/(z0 + rs)
    const gC = cComp / dt, f = (v) => bufferCurrent(model, v, kk, vcc, corner) + (v - 2 * bIn) / (z0 + rs) + gC * (v - vpad);
    const vp = s === 0 ? vpad0 : bisect(f, -2 * vcc, 3 * vcc), iLine = (vp - 2 * bIn) / (z0 + rs), vline = vp - rs * iLine;
    vpad = vp; fw[slot] = vline - bIn;
    // receiver end: v = 2 a − z0·i, i = v / rLoad + cLoad dv/dt (backward Euler)
    const gL = (Number.isFinite(rLoad) ? 1 / rLoad : 0) + cLoad / dt, vx = s === 0 ? vStart : (2 * aIn / z0 + cLoad / dt * vrx) / (1 / z0 + gL);
    vrx = vx; bw[slot] = vx - aIn;
    t.push(time); vd.push(vline); vr.push(vx);
    if (time < 2 * td) launch = vline; // the level on the line input just before the first reflection comes back
  }
  const hi = Math.max(vStart, vEnd), lo = Math.min(vStart, vEnd), sgn = edge === 'rise' ? 1 : -1;
  let overshoot = 0, undershoot = 0; for (const v of vr) { overshoot = Math.max(overshoot, v - hi); undershoot = Math.max(undershoot, lo - v); }
  // ringback: the largest fall back toward the start after the first peak beyond the end level
  let peakAt = -1; for (let i = 1; i < vr.length - 1; i++) if (sgn * (vr[i] - vEnd) > 0 && sgn * (vr[i] - vr[i - 1]) >= 0 && sgn * (vr[i + 1] - vr[i]) < 0) { peakAt = i; break; }
  let ringback = 0; if (peakAt >= 0) for (let i = peakAt; i < vr.length; i++) ringback = Math.max(ringback, sgn * (vEnd - vr[i]));
  const vth = edge === 'rise' ? model.vinh : model.vinl; let thresholdTime = null, crossings = 0;
  if (Number.isFinite(vth)) for (let i = 1; i < vr.length; i++) if ((vr[i - 1] - vth) * (vr[i] - vth) < 0 || (vr[i] === vth && vr[i - 1] !== vth)) { crossings++; if (thresholdTime === null) thresholdTime = t[i - 1] + (t[i] - t[i - 1]) * (vth - vr[i - 1]) / (vr[i] - vr[i - 1]); }
  const rDriver = driverResistance(model, edge === 'rise' ? 'high' : 'low', vcc, corner), longLine = ramp < 2 * td;
  if (longLine) notes.push('longline'); if (crossings > 1) notes.push('recross'); if (overshoot > 0.1 * Math.abs(vEnd - vStart) || undershoot > 0.1 * Math.abs(vEnd - vStart)) notes.push('overshoot');
  if (!Number.isFinite(vth)) notes.push('nothreshold');
  return { ok: true, t, vDriver: vd, vReceiver: vr, vStart, vEnd, launch, rDriver, ramp, cComp, vcc, z0, td, overshoot, undershoot, ringback, thresholdTime, crossings, longLine, rSeriesSuggested: Math.max(0, z0 - rDriver), notes };
}

/** A small IBIS file of a made-up 3.3 V driver (linear 25 ohm pull-up and pull-down), for the example button and the tests. Not a real device. */
export const EXAMPLE_IBIS = `[IBIS Ver]   3.2
[File Name]  example.ibs
[File Rev]   1.0
[Date]       2026-11-24
[Source]     Made up for the CadCraft Circuit simulation add-on. Not a real device.
[Component]  EXAMPLE_DRIVER
[Manufacturer] None
[Package]
| variable   typ      min      max
R_pkg        0.2      0.1      0.3
L_pkg        2.0nH    1.0nH    3.0nH
C_pkg        0.5pF    0.3pF    0.8pF
[Pin] signal_name model_name R_pin L_pin C_pin
1     OUT1        DRV25
2     IN1         RCV
[Model]      DRV25
Model_type   Output
Polarity     Non-Inverting
C_comp       2.0pF    1.5pF    2.5pF
[Voltage Range]  3.3V  3.0V  3.6V
[Pulldown]
| voltage    I(typ)    I(min)    I(max)
-3.3         -132.0m   -110.0m   -165.0m
0.0          0.0       0.0       0.0
3.3          132.0m    110.0m    165.0m
6.6          264.0m    220.0m    330.0m
[Pullup]
-3.3         132.0m    110.0m    165.0m
0.0          0.0       0.0       0.0
3.3          -132.0m   -110.0m   -165.0m
6.6          -264.0m   -220.0m   -330.0m
[Ramp]
dV/dt_r      1.32/0.30n  1.20/0.40n  1.44/0.20n
dV/dt_f      1.32/0.30n  1.20/0.40n  1.44/0.20n
R_load = 50
[Model]      RCV
Model_type   Input
Vinl = 0.8
Vinh = 2.0
C_comp       3.0pF    2.5pF    3.5pF
[Voltage Range]  3.3V  3.0V  3.6V
[GND Clamp]
-3.3         -1.0      NA        NA
-0.7         -10.0m    NA        NA
-0.4         0.0       NA        NA
3.3          0.0       NA        NA
[POWER Clamp]
-3.3         1.0       NA        NA
-0.7         10.0m     NA        NA
-0.4         0.0       NA        NA
3.3          0.0       NA        NA
[End]
`;

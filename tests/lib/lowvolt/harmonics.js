/* SPDX-License-Identifier: Apache-2.0 */
/**
 * harmonics.js — harmonic currents in the low-voltage tree (0.12 EC.12.2; DOM-free). Textbook definitions only; no standard's table is copied.
 *
 * A load can carry a spectrum: lines "order, percent" (percent of its own fundamental current), or a preset. Per circuit, from the loads:
 *   I1       fundamental current of a load = (watts · qty · factor / pf) / (√3 · U) for a three-pole circuit, / U otherwise (the calculation's own volts)
 *   Ih       the circuit's current at order h = Σ over loads of I1_load · pct_h / 100   (loads add arithmetically: they are taken as in phase, a safe side)
 *   THDi     √(Σ Ih²) / I1                                                    IEEE 519 / IEC 61000 definition of total harmonic distortion
 *   Irms     √(I1² + Σ Ih²) = I1 · √(1 + THDi²)
 *   neutral  balanced three-phase four-wire: the fundamental and the non-triplen orders cancel in the neutral; triplen orders (h = 3, 9, 15 ...) are in
 *            phase in the three lines and add: In = 3 · √(Σ_triplen Ih²)        (textbook, e.g. in any power-quality text)
 *            shown for three-pole circuits as "if the circuit has a neutral conductor of the same size as a line conductor"
 *   board    Ih summed over the board's circuits (and the boards below, through the feeder circuits); THDv: the board's source impedance at the fundamental is
 *            Zk = c · U / (√3 · Ik″) with R = Zk / √(1 + (X/R)²); at order h the reactance grows as h: Zh = R + j·h·X (skin effect left out);
 *            Vh = √3 · |Zh| · Ih (line to line, as a share of U)            THDv = √(Σ Vh²) / U
 *   K-factor K = Σ (h² · Ih²) / Σ Ih²   over all orders including the fundamental   (the definition in IEEE C57.110 / UL 1561)
 *   presets  six-pulse bridge: Ih = I1/h at h = 5, 7, 11, 13, 17, 19, 23, 25; twelve-pulse: h = 11, 13, 23, 25. The ideal 1/h shape of an ideal
 *            rectifier with a very stiff DC side and no source impedance (any power-electronics text); real converters have lower values.
 * The cable check uses the RMS current (and, for the neutral, In) against the capacity in use of the same row; the limit of THDv is the person's setting
 * (REQUIREMENTS.thdVLimitPct, EN 50160 and IEC 61000-2-2 level 8 %, NOT checked against the standard).
 */
export const PRESETS = {
  sixpulse: { orders: [5, 7, 11, 13, 17, 19, 23, 25], shape: '1/h', cite: 'Ideal six-pulse bridge: Ih = I1 / h for h = 6k ± 1 (any power-electronics text); an upper bound, real converters are lower' },
  twelvepulse: { orders: [11, 13, 23, 25], shape: '1/h', cite: 'Ideal twelve-pulse bridge: Ih = I1 / h for h = 12k ± 1; an upper bound' },
};
export const MAX_ORDER = 50;

/** Spectrum text or a preset id → { ok, lines: [{ h, pct }], errors }. Orders 2 to 50, percent 0 to 200. */
export function parseSpectrum(text) {
  const t = String(text ?? '').trim();
  if (PRESETS[t]) return { ok: true, lines: PRESETS[t].orders.map((h) => ({ h, pct: 100 / h })), errors: [], preset: t };
  const lines = [], errors = [];
  t.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim(); if (!line) return;
    const p = line.split(/[,;\t\s]+/).map(Number);
    if (p.length < 2 || !(Number.isInteger(p[0]) && p[0] >= 2 && p[0] <= MAX_ORDER) || !(p[1] >= 0 && p[1] <= 200)) { if (i === 0 && Number.isNaN(p[0])) return; errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    if (lines.some((l) => l.h === p[0])) { errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    lines.push({ h: p[0], pct: p[1] });
  });
  lines.sort((a, b) => a.h - b.h);
  return { ok: errors.length === 0, lines, errors, preset: '' };
}
export const isTriplen = (h) => h % 3 === 0;

/** THD (ratio), RMS and K from a fundamental and a list of { h, a } (amperes). */
export function distortion(i1, ih) {
  const sq = ih.reduce((s, x) => s + x.a * x.a, 0), thd = i1 > 0 ? Math.sqrt(sq) / i1 : 0;
  const den = i1 * i1 + sq, num = i1 * i1 + ih.reduce((s, x) => s + x.h * x.h * x.a * x.a, 0);
  return { thd, rms: Math.sqrt(i1 * i1 + sq), k: den > 0 ? num / den : 1, neutral: 3 * Math.sqrt(ih.filter((x) => isTriplen(x.h)).reduce((s, x) => s + x.a * x.a, 0)) };
}

/**
 * result = calculate(project). → { circuits: [{ id, name, board, i1, ih: [{ h, a }], thd, rms, neutral, k, neutralOver, rmsOver, iz }], boards: [{ id, name, i1: null, ih, thdI, thdV, vh, k, over }], any, problems }
 * Circuits whose loads carry no spectrum are left out. A board's current is the sum of the circuits that feed loads on it and of the boards below it.
 */
export function analyzeHarmonics(result) {
  const p = result.project, S = p.settings, rows = new Map(result.circuits.map((r) => [r.id, r]));
  const out = { circuits: [], boards: [], any: false, problems: [] };
  const own = new Map();   // circuit id → { i1, ih: Map h → A }
  for (const c of p.circuits) {
    const r = rows.get(c.id); if (!r) continue;
    const den = r.phases === 3 ? Math.sqrt(3) * r.volts : r.volts;
    let i1 = 0; const ih = new Map(); let has = false;
    for (const l of c.loads) {
      const base = l.watts * l.qty * l.factor / (l.pf > 0 ? l.pf : 1) / den;
      i1 += base;
      const sp = parseSpectrum(l.harm);
      if (l.harm && sp.ok && sp.lines.length) { has = true; for (const x of sp.lines) ih.set(x.h, (ih.get(x.h) || 0) + base * x.pct / 100); }
    }
    own.set(c.id, { i1, ih, has });
  }
  const sub = new Map();   // board id → { i1, ih } from circuits on it (including what they feed)
  const circuitTotal = (id, seen = new Set()) => {
    if (seen.has(id)) return { i1: 0, ih: new Map() };
    seen.add(id);
    const o = own.get(id) || { i1: 0, ih: new Map() }, r = rows.get(id), tot = { i1: o.i1, ih: new Map(o.ih) };
    if (r && r.feeds) { const b = boardTotal(r.feeds, seen); tot.i1 += b.i1; for (const [h, a] of b.ih) tot.ih.set(h, (tot.ih.get(h) || 0) + a); }
    return tot;
  };
  const boardTotal = (bid, seen = new Set()) => {
    const tot = { i1: 0, ih: new Map() };
    for (const c of p.circuits) if (c.board === bid) { const t = circuitTotal(c.id, seen); tot.i1 += t.i1; for (const [h, a] of t.ih) tot.ih.set(h, (tot.ih.get(h) || 0) + a); }
    return tot;
  };
  for (const c of p.circuits) {
    const o = own.get(c.id), r = rows.get(c.id); if (!o || !o.has) continue;
    out.any = true;
    const ih = [...o.ih].map(([h, a]) => ({ h, a })).sort((x, y) => x.h - y.h), d = distortion(o.i1, ih);
    const three = r.phases === 3, iz = r.iz;
    const rec = { id: c.id, name: c.name || c.number, board: c.board, i1: o.i1, ih, thd: d.thd, rms: d.rms, k: d.k, neutral: three ? d.neutral : null, iz, rmsOver: iz !== null && iz !== undefined && d.rms > iz + 1e-9, neutralOver: three && iz !== null && iz !== undefined && d.neutral > iz + 1e-9, deviceOver: !!(r.in && d.rms > r.in + 1e-9) };
    out.circuits.push(rec);
    if (rec.rmsOver) out.problems.push({ code: 'harmrms', severity: 'error', about: c.id, vars: { name: rec.name, rms: d.rms, iz } });
    if (rec.neutralOver) out.problems.push({ code: 'harmneutral', severity: 'error', about: c.id, vars: { name: rec.name, neutral: d.neutral, iz } });
    if (rec.deviceOver) out.problems.push({ code: 'harmdevice', severity: 'warning', about: c.id, vars: { name: rec.name, rms: d.rms, in: r.in } });
  }
  const U = p.source.volts;
  for (const b of result.boards) {
    const t = boardTotal(b.id);
    if (![...t.ih.values()].some((a) => a > 0) || !(b.ikMax > 0)) continue;
    const zk = S.cMax * U / (Math.sqrt(3) * b.ikMax), xr = b.closed && b.closed.xr > 0 ? b.closed.xr : 1, R = zk / Math.sqrt(1 + xr * xr), X = R * xr;
    const ih = [...t.ih].map(([h, a]) => ({ h, a })).sort((x, y) => x.h - y.h);
    const vh = ih.map((x) => ({ h: x.h, v: Math.sqrt(3) * Math.hypot(R, x.h * X) * x.a }));
    const thdV = Math.sqrt(vh.reduce((s, x) => s + x.v * x.v, 0)) / U, d = distortion(t.i1, ih);
    const rec = { id: b.id, name: b.name, i1: t.i1, ih, vh, thdI: d.thd, thdV, k: d.k, over: thdV * 100 > S.thdVLimitPct + 1e-9, zkOhm: zk, rOhm: R, xOhm: X };
    out.boards.push(rec);
    if (rec.over) out.problems.push({ code: 'harmthdv', severity: 'warning', about: b.id, vars: { name: b.name, pct: thdV * 100, limit: S.thdVLimitPct } });
  }
  return out;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * heatsink.js — a heat sink helper for one part on a board (0.12 EC.4.2). DOM-free. An ESTIMATE, not a thermal approval.
 *
 * From the part's power and the temperature it may not exceed, the thermal resistance the sink must have is
 *     theta_sa(required) = (Tj_max - Ta) / P - theta_jc - theta_cs                       (series resistances, junction to ambient)
 * and a plate-fin sink (base + straight fins, one piece of metal) is sized to meet it inside the space the enclosure leaves.
 *
 * Model (all SI inside, mm on the interface):
 *   fin efficiency       eta = tanh(m Lc) / (m Lc), m = sqrt(2 h / (k t_f)), Lc = H + t_f / 2          [Incropera et al., Fundamentals of Heat and Mass
 *                        Transfer, 6th ed., ch. 3, straight rectangular fin with the tip corrected]
 *   natural convection   channel between two isothermal plates, composite Elenbaas form
 *                        Nu_S = [576 / El^2 + 2.873 / El^(1/2)]^(-1/2), El = Ra_S (S / L), Nu_S = h S / k_air    [Bar-Cohen and Rohsenow, J. Heat Transfer 106
 *                        (1984) 116-123]  (written from memory of the paper; tested only for its limits and for plausible magnitudes)
 *   forced convection    ducted flow along the fins (no bypass): h = max(flat plate, 7.54 k / (2 S)); flat plate average
 *                        Nu_L = 0.664 Re_L^(1/2) Pr^(1/3) (laminar)  [Incropera ch. 7]; 7.54 is the fully developed laminar Nu of parallel
 *                        plates at constant wall temperature (Nu based on D_h = 2 S)  [Incropera ch. 8]
 *   air                  ideal gas density, Sutherland's law for viscosity and conductivity, constant cp (as in lib/emfields thermal.js; the values at 300 K are
 *                        checked against the textbook table in the test)
 *   base conduction      t_b / (k A_base) added in series. Spreading resistance in a base smaller than the part's footprint is NOT modelled.
 * Not modelled: radiation inside the channels (it is small for a narrow channel), flow bypass round the sink, the part's own footprint, heat
 * spreading in the board, mixed convection, altitude (pressure is an input). Expect ±30 % or worse against a measurement; the table of a
 * sink maker, measured with the person's own part, outranks every number from here.
 */
export const K = 273.15, G = 9.80665, R_AIR = 287.05, CP_AIR = 1006, SIGMA = 5.670374419e-8;
export const MATERIALS = { aluminum: { k: 200, name: 'aluminum (typical extrusion alloy)' }, copper: { k: 390, name: 'copper' } };

/** Dry air at absolute temperature T (K), pressure p (Pa) [ideal gas; Sutherland: White, Viscous Fluid Flow]. */
export function air(T, p = 101325) {
  const rho = p / (R_AIR * T), mu = 1.716e-5 * Math.pow(T / 273.15, 1.5) * (273.15 + 110.4) / (T + 110.4), k = 0.0241 * Math.pow(T / 273.15, 1.5) * (273.15 + 194) / (T + 194);
  return { rho, mu, k, cp: CP_AIR, nu: mu / rho, alpha: k / (rho * CP_AIR), Pr: mu * CP_AIR / k, beta: 1 / T };
}
/** Fin efficiency of a straight rectangular fin, tip corrected. h W/m2K, k W/mK, t and H in m. */
export function finEfficiency(h, k, t, H) { const m = Math.sqrt(2 * h / (k * t)), mL = m * (H + t / 2); return mL < 1e-9 ? 1 : Math.tanh(mL) / mL; }
/** Nusselt number (on the gap S) of symmetric isothermal parallel plates in natural convection, Elenbaas number El = Ra_S S / L. */
export const nuChannel = (El) => (El <= 0 ? 0 : Math.pow(576 / (El * El) + 2.873 / Math.sqrt(El), -0.5));

/** Geometry of a plate-fin sink. mm. n fins across width W, thickness tf, height H, length L (along the flow / vertical), base thickness tb. */
export function sinkGeometry({ W, L, tb, H, tf, n }) {
  const S = n > 1 ? (W - n * tf) / (n - 1) : 0;
  return { W, L, tb, H, tf, n, S, valid: n >= 1 && S > 0 || n === 1, Afin: 2 * H * L * n + n * tf * L, Abase: Math.max(0, (n - 1) * S * L), Abottom: W * L, volume: W * L * tb + n * tf * H * L };
}

/**
 * Thermal resistance (K/W) of a sink with its base at a given temperature rise. opts: { material, tAmbient (C), flow ('natural' | speed m/s), orient ('vertical' = fins
 * vertical, flow along L; 'horizontal' = base horizontal, fins up, treated as vertical channels of length W: the usual cross-flow caveat applies), emissivity, pressure }.
 * Returns { theta, h, eta, dT, iterations }. Iterates because h depends on the temperature difference.
 */
export function sinkResistance(geom, power, opts = {}) {
  const k = (opts.material && MATERIALS[opts.material] ? MATERIALS[opts.material] : MATERIALS.aluminum).k, Ta = (opts.tAmbient ?? 25) + K, p = opts.pressure || 101325, eps = opts.emissivity ?? 0.1;
  const W = geom.W / 1000, L = geom.L / 1000, tb = geom.tb / 1000, H = geom.H / 1000, tf = geom.tf / 1000, S = geom.S / 1000, n = geom.n;
  const speed = typeof opts.flow === 'number' ? opts.flow : 0;
  let dT = Math.max(5, power * 1), h = 5, eta = 1, theta = 1, it = 0;
  for (; it < 200; it++) {
    const Tf = Ta + dT / 2, a = air(Tf, p);
    if (speed > 0) { const Re = speed * L / a.nu, hPlate = 0.664 * Math.sqrt(Re) * Math.cbrt(a.Pr) * a.k / L, hDev = n > 1 ? 7.54 * a.k / (2 * S) : 0; h = Math.max(hPlate, hDev); }
    else if (n > 1) { const Ra = G * a.beta * Math.max(dT, 0.1) * S ** 3 / (a.nu * a.alpha), El = Ra * S / L; h = nuChannel(El) * a.k / S; }
    else h = 5;
    // a little radiation from the outer faces only (the channels see each other and exchange almost nothing)
    const hr = eps * SIGMA * ((Ta + dT) ** 2 + Ta * Ta) * (2 * Ta + dT);
    const outer = 2 * H * L + n * tf * L, hOuter = h + hr;   // outer fin faces and the exposed top
    eta = finEfficiency(h, k, tf, H);
    const AfinIn = Math.max(0, geom.Afin / 1e6 - outer), Aoth = geom.Abase / 1e6;
    const gConv = h * (Aoth + eta * AfinIn) + finEfficiency(hOuter, k, tf, H) * hOuter * outer;
    const rBase = tb / (k * W * L);
    theta = 1 / Math.max(gConv, 1e-12) + rBase;
    const nd = power * theta; if (Math.abs(nd - dT) < 1e-9) { dT = nd; break; }
    dT += 0.5 * (nd - dT);
  }
  return { theta, h, eta, dT, iterations: it + 1 };
}

/** Required resistance of the sink: (Tj_max - Ta) / P - theta_jc - theta_cs. A value at or below 0 means no sink can meet the limit. */
export const requiredThetaSA = ({ power, tJmax, tAmbient, thetaJC = 0, thetaCS = 0 }) => (tJmax - tAmbient) / power - thetaJC - thetaCS;

/**
 * Search plate-fin sinks inside a space: { power W, tJmax C, tAmbient C, thetaJC, thetaCS (K/W), maxW, maxL, maxH (mm; maxH is the room the enclosure leaves above the part),
 * tf (fin thickness, default 1.2 mm), tb (base, default 3 mm), minGap (default 2 mm natural / 1 mm forced), flow ('natural' or m/s), material, orient, emissivity }.
 * → { required, options: [{ n, H, geom, theta, h, eta, tJ, meets }], best (lowest theta), pick (smallest volume that meets, else best), meets, problems }.
 */
export function designSink(i) {
  const problems = [], power = +i.power;
  if (!(power > 0)) return { required: NaN, options: [], best: null, pick: null, meets: false, problems: [{ code: 'sink.power' }] };
  const tf = i.tf > 0 ? i.tf : 1.2, tb = i.tb > 0 ? i.tb : 3, forced = typeof i.flow === 'number' && i.flow > 0, minGap = i.minGap > 0 ? i.minGap : forced ? 1 : 2;
  const required = requiredThetaSA(i), W = i.maxW, L = i.maxL, maxH = i.maxH;
  if (!(W > 0 && L > 0 && maxH > 0)) return { required, options: [], best: null, pick: null, meets: false, problems: [{ code: 'sink.space' }] };
  if (!(required > 0)) problems.push({ code: 'sink.noroom', vars: { required } });
  const options = [], base = { material: i.material, tAmbient: i.tAmbient, flow: i.flow, emissivity: i.emissivity, pressure: i.pressure };
  const nMax = Math.max(1, Math.floor((W + minGap) / (tf + minGap)));
  for (let n = 2; n <= nMax; n++) for (let H = 5; H <= maxH + 1e-9; H += Math.max(1, Math.min(2.5, maxH / 12))) {
    const geom = sinkGeometry({ W, L, tb, H: Math.min(H, maxH), tf, n }); if (!(geom.S >= minGap - 1e-9)) continue;
    const r = sinkResistance(geom, power, base), tJ = i.tAmbient + power * (r.theta + (i.thetaJC || 0) + (i.thetaCS || 0));
    options.push({ n, H: geom.H, geom, theta: r.theta, h: r.h, eta: r.eta, tJ, meets: required > 0 && r.theta <= required + 1e-12 });
  }
  if (!options.length) return { required, options, best: null, pick: null, meets: false, problems: [...problems, { code: 'sink.space' }] };
  const best = options.reduce((a, b) => (b.theta < a.theta ? b : a)), good = options.filter((o) => o.meets), pick = good.length ? good.reduce((a, b) => (b.geom.volume < a.geom.volume ? b : a)) : best;
  return { required, options, best, pick, meets: good.length > 0, problems, forced, minGap, tf, tb };
}

/** Height of the sink's top above the board face for a part: part height + base + fins (the interface layer is thin and left out). */
export const sinkTop = (partHeight, geom) => partHeight + geom.tb + geom.H;

/**
 * Bodies for a sink on a part (board coordinates, z up, top side): a base and the fins, as prisms like enclosure.js bodies.
 * part = a board part; geom from sinkGeometry; the fins run along y (length L), spread along x, centred on the part.
 */
export function sinkPrisms(part, geom, partHeight) {
  const cx = part.x, cy = part.y, x0 = cx - geom.W / 2, y0 = cy - geom.L / 2, z0 = partHeight, z1 = z0 + geom.tb, out = [];
  const rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
  // i18n-ignore: names of the 3-D bodies written into the exported enclosure model (stored geometry names, not panel text)
  out.push({ name: part.ref + ' sink base', kind: 'sink', outer: rect(x0, y0, x0 + geom.W, y0 + geom.L), z0, z1 });
  const pitch = geom.n > 1 ? (geom.W - geom.tf) / (geom.n - 1) : 0;
  // i18n-ignore: name of a 3-D body written into the exported enclosure model (stored geometry name)
  for (let i = 0; i < geom.n; i++) { const fx = geom.n > 1 ? x0 + i * pitch : cx - geom.tf / 2; out.push({ name: part.ref + ' sink fin ' + (i + 1), kind: 'sink', outer: rect(fx, y0, fx + geom.tf, y0 + geom.L), z0: z1, z1: z1 + geom.H }); }
  return out;
}

/**
 * Thermal hand-off to the Fields add-on (EC.9): the values of its "cool" tool in board mode. powers = { ref: { power W, jc K/W, cb K/W, ca K/W (case to air direct; a sink goes here as theta_cs + theta_sa) } }.
 * Board size in mm from the outline's box; ambient and the rest are the person's. Names are the part references. → { tool: 'cool', values, partsTable, notes }.
 * The Fields tool treats the board as ONE temperature (no spreading), so the hand-off says so.
 */
export function thermalHandoff(board, powers, opts = {}) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of board.outline) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const rows = [], notes = [], num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
  for (const part of board.parts) { const q = powers[part.ref]; if (!q || !(num(q.power) > 0)) continue; rows.push([part.ref, num(q.power), Math.max(num(q.jc, 1), 0.01), Math.max(num(q.cb, 20), 0.01), Math.max(num(q.ca, 0), 0)]); }
  if (!rows.length) notes.push('none');
  const w = x1 - x0, h = y1 - y0;
  return { tool: 'cool', values: { mode: 'board', ambient: num(opts.ambient, 25), w: +w.toFixed(2), h: +h.toFixed(2), emis: num(opts.emissivity, 0.9), orient: opts.orientation === 'horizontal' ? 'horizontal' : 'vertical', speed: num(opts.speed, 0), extra: num(opts.extra, 0), parts: rows.map((r) => r.join(', ')).join('\n') }, rows, notes };
}

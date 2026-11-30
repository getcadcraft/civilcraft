/* SPDX-License-Identifier: Apache-2.0 */
/**
 * run.js — one calculation of the European loads add-on: the model's rooms + the designer's inputs + a weather year in, every result out
 * (0.12 SU.1979). Host-free, 64-bit. The two methods are en12831.js (design heat load) and iso52016.js (the hourly zones); this file only prepares
 * their inputs and gathers their answers.
 *
 *   ROOM_DEFAULTS, ROOM_LIMITS   the inputs of a room (building-wide values, each room may carry its own): starting values the designer sets, not
 *       taken from any standard
 *   cleanSettings(o) → { format: 'cc-eu-loads', country, typed, climate: { thetaE, thetaEm, thetaSummer, hBuild }, defaults, rooms: { guid: { … } }, soil, perimeter }
 *   roomInputs(settings, guid) → the room's inputs (defaults + its own)
 *   heating(building, settings, weather?) → { ok, missing?, need?, result?, thetaE, ground, assumed }   EN 12831-1 only; needs no weather year when
 *       the designer typed the external design temperature and the annual mean
 *   hourly(building, settings, year, { tick }) → Promise<{ rooms, building, assumed }>   the hourly year, the design day, the latent loads
 *   calc(building, settings, year | null, { tick }) → Promise<{ heating, hourly | null, at, weather }>
 *
 *   building = { name, north (true when the model has a true north), perimeter (m, the lowest level's outside walls; null = not known),
 *     rooms: [{ id, guid, name, area, volume, height, parts: [{ id, name, kind: 'wall' | 'roof' | 'floor' | 'window' | 'door' | 'other', exposure:
 *       'outside' | 'ground' | 'adjacent', adj (room id), area, u, source, az (° clockwise from north), tilt (0 up, 90 upright, 180 down), g? }] }] }
 */
import { heatLoad, externalDesign, timeConstant } from './en12831.js';
import { buildZone, simulate, latent, RHO_C } from './iso52016.js';
import { tilted, design, hottestDay, humidityRatio, stamp } from './climate.js';
import { slab, periodic, virtualGround, uEquiv, SOILS } from './ground.js';
import { resolve, cleanTyped, COUNTRIES } from './profiles.js';

export const FORMAT = 'cc-eu-loads';
export const F_W = 0.9;   // glazing: what gets through over the day against the figure for light square to the glass
export const ROOM_DEFAULTS = Object.freeze({ heated: 1, thetaH: 20, cooled: 1, thetaC: 26, thetaU: 10, perPerson: 0, wPerson: 70, gPerson: 0, wLights: 0, wEquip: 0, occFrom: 8, occTo: 18, days: 'all', standby: 0,
  ach: 0.5, qSupA: 0, qExhA: 0, etaRec: 0, kappaExt: 110, kappaInt: 110, gGlass: 0.6, frame: 0.3, blind: 'none', blindFactor: 0.3, blindAt: 300, aSol: 0.6, humid: 0, rhMin: 30, rhMax: 60 });
export const ROOM_LIMITS = Object.freeze({ heated: [0, 1], thetaH: [5, 35], cooled: [0, 1], thetaC: [15, 35], thetaU: [-30, 35], perPerson: [0, 500], wPerson: [0, 300], gPerson: [0, 500], wLights: [0, 100], wEquip: [0, 500], occFrom: [0, 24], occTo: [0, 24], standby: [0, 1],
  ach: [0, 20], qSupA: [0, 50], qExhA: [0, 50], etaRec: [0, 0.99], kappaExt: [0, 1000], kappaInt: [0, 1000], gGlass: [0, 1], frame: [0, 0.9], blindFactor: [0, 1], blindAt: [0, 1500], aSol: [0, 1], humid: [0, 1], rhMin: [0, 100], rhMax: [0, 100] });
const CHOICES = { days: ['all', 'weekdays'], blind: ['none', 'auto', 'closed'] };
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

function cleanRoom(o, base = {}) {
  const out = { ...base };
  for (const [k, v] of Object.entries(o && typeof o === 'object' ? o : {})) {
    if (CHOICES[k]) { if (CHOICES[k].includes(v)) out[k] = v; continue; }
    const lim = ROOM_LIMITS[k], x = num(v);
    if (lim && x !== null && x >= lim[0] && x <= lim[1]) out[k] = x;
  }
  return out;
}
export function cleanSettings(o) {
  const s = o && typeof o === 'object' ? o : {};
  const within = (v, lo, hi) => { const x = num(v); return x !== null && x >= lo && x <= hi ? x : null; };
  const rooms = {};
  for (const [g, r] of Object.entries(s.rooms && typeof s.rooms === 'object' ? s.rooms : {}).slice(0, 5000)) { if (typeof g !== 'string' || g.length > 40) continue; const c = cleanRoom(r); if (Object.keys(c).length) rooms[g] = c; }
  const c = s.climate && typeof s.climate === 'object' ? s.climate : {};
  return { format: FORMAT, country: COUNTRIES.includes(s.country) ? s.country : '', typed: cleanTyped(s.typed),
    climate: { thetaE: within(c.thetaE, -60, 25), thetaEm: within(c.thetaEm, -30, 35), thetaSummer: within(c.thetaSummer, 10, 60), hBuild: within(c.hBuild, -500, 5000) },
    defaults: cleanRoom(s.defaults, { ...ROOM_DEFAULTS }), rooms, soil: SOILS[s.soil] ? s.soil : 'sand', perimeter: within(s.perimeter, 1, 100000) };
}
export const roomInputs = (settings, guid) => ({ ...ROOM_DEFAULTS, ...settings.defaults, ...(settings.rooms[guid] || {}) });

function groundOf(building, settings, P) {
  const soil = SOILS[settings.soil] || SOILS.sand, heated = building.rooms.filter((r) => roomInputs(settings, r.guid).heated);
  let area = 0, ua = 0;
  for (const r of heated) for (const p of r.parts) if (p.exposure === 'ground') { area += p.area; ua += p.area * p.u; }
  if (!(area > 0)) return null;
  const typedP = settings.perimeter, perimeter = typedP ?? building.perimeter ?? 4 * Math.sqrt(area);
  const how = typedP ? 'typed' : building.perimeter ? 'model' : 'square';
  const uMean = ua / area, rFloor = Math.max(0, 1 / uMean - 0.17 - 0.04);
  const s = slab({ area, perimeter, lambda: soil.lambda, rFloor });
  const Hpe = periodic({ perimeter, lambda: soil.lambda, dt: s.dt, depth: soil.depth });
  return { area, perimeter, how, soil: settings.soil, B: s.B, U: s.U, Hg: s.Hg, Hpe, fitted: P.ground ? uEquiv(P.ground, s.B, 0, uMean + (P.values.dUtb ?? 0)) : null,
    uOf: (u) => { const one = slab({ area, perimeter, lambda: soil.lambda, rFloor: Math.max(0, 1 / u - 0.17 - 0.04) }); const fit = P.ground ? uEquiv(P.ground, one.B, 0, u + (P.values.dUtb ?? 0)) : null; return fit ?? one.U; } };
}

export function heating(building, settings, year = null) {
  const P = resolve(settings.typed), V = P.values, d = year ? design(year) : null;
  const need = [];
  const ref = settings.climate.thetaE ?? (d ? d.winter996 : null), thetaEm = settings.climate.thetaEm ?? (d ? d.mean : null);
  if (ref === null) need.push('thetaE');
  if (thetaEm === null) need.push('thetaEm');
  if (P.missing.length || need.length) return { ok: false, missing: P.missing, need };
  const g = groundOf(building, settings, P);
  const mk = (thetaE) => {
    const rooms = building.rooms.map((r) => {
      const I = roomInputs(settings, r.guid);
      return { id: r.id, name: r.name, area: r.area, volume: r.volume, height: r.height, heated: !!I.heated, theta: I.heated ? I.thetaH : I.thetaU,
        qSup: I.qSupA * r.area, qExh: I.qExhA * r.area,
        parts: r.parts.filter((p) => p.area > 0 && p.u > 0).map((p) => ({ name: p.name, kind: p.kind, exposure: p.exposure, adj: p.adj, area: p.area, u: p.u, uEquiv: p.exposure === 'ground' && g ? g.uOf(p.u) : undefined })) };
    });
    return heatLoad(rooms, { thetaE, thetaEm, dUtb: V.dUtb, fThetaAnn: V.fThetaAnn, fGw: V.fGw, nMin: V.nMin, qEnv50: V.qEnv50, fQv: V.fQv, fFac: V.fFac, fDir: V.fDir, vLeak: V.vLeak, dpAtd: V.dpAtd, fIz: V.fIz,
      etaRec: Math.max(0, ...building.rooms.map((r) => roomInputs(settings, r.guid).etaRec)), phiHu: V.phiHu, thetaNeighbour: thetaEm });
  };
  const hBuild = settings.climate.hBuild ?? V.hRef;
  let ext = externalDesign({ thetaRef: ref, gradient: V.gradient, hBuild, hRef: V.hRef });
  let result = mk(ext.theta), tau = null;
  if (P.tau) {
    tau = timeConstant({ cEff: P.tau.cEff, volume: result.building.volume, H: result.building.H });
    ext = externalDesign({ thetaRef: ref, gradient: V.gradient, hBuild, hRef: V.hRef, tau, kTau: P.tau.kTau, d0: P.tau.d0, dMax: P.tau.dMax, dMin: P.tau.dMin });
    result = mk(ext.theta);
  }
  const assumed = ['one-zone'];
  if (g && !P.ground) assumed.push('ground-13370');
  if (g && g.how === 'square') assumed.push('perimeter-square');
  if (settings.climate.thetaE === null) assumed.push('thetaE-file');
  if (settings.climate.thetaEm === null) assumed.push('thetaEm-file');
  if (result.rooms.some((r) => r.tall)) assumed.push('tall-rooms');
  if (!building.north) assumed.push('no-north');
  return { ok: true, result, params: P, thetaE: { ...ext, ref, fromFile: settings.climate.thetaE === null, mean: thetaEm, tau }, ground: g && { area: g.area, perimeter: g.perimeter, how: g.how, soil: g.soil, B: g.B, U: g.U, fitted: g.fitted }, assumed };
}

function occupied(year, I) {
  const occ = new Uint8Array(year.n);
  for (let i = 0; i < year.n; i++) {
    const h = year.hour[i] - 0.5, dayIdx = Math.floor(i / 24), wd = (year.startDay + dayIdx) % 7;
    const inHours = I.occFrom <= I.occTo ? h >= I.occFrom && h < I.occTo : h >= I.occFrom || h < I.occTo;
    occ[i] = inHours && (I.days === 'all' || wd < 5) ? 1 : 0;
  }
  return occ;
}
const slice = (a, from, len) => a.slice(from, from + len);

export async function hourly(building, settings, year, { tick = null } = {}) {
  const n = year.n, d = design(year), P = resolve(settings.typed);
  const g = groundOf(building, settings, { ...P, ground: null });
  const tVirtM = g ? virtualGround(d.monthly, { Hg: g.Hg, Hpe: g.Hpe }) : null;
  const sunCache = new Map();
  const sunOn = (az, tilt) => { const k = Math.round(az) + '|' + Math.round(tilt); let v = sunCache.get(k); if (!v) { const s = tilted(year, Math.round(az), Math.round(tilt)); v = Float64Array.from(s.dir, (x, i) => x + s.dif[i] + s.gnd[i]); sunCache.set(k, v); } return v; };
  const hot = hottestDay(year), shift = (settings.climate.thetaSummer ?? hot.max) - hot.max;
  const hasHum = !Number.isNaN(year.tdp[0]) && !year.tdp.some(Number.isNaN);
  const xOut = hasHum ? Float64Array.from(year.tdp, (t, i) => humidityRatio(t, year.p[i])) : null;
  const total = { cool: new Float64Array(n), heat: new Float64Array(n), dayCool: new Float64Array(24), dehum: new Float64Array(n), hum: new Float64Array(n) };
  const rooms = [];
  let done = 0;
  for (const r of building.rooms) {
    const I = roomInputs(settings, r.guid);
    if (!I.heated) { rooms.push({ id: r.id, guid: r.guid, name: r.name, area: r.area, conditioned: false }); done++; continue; }
    // the room's elements: parts of the same construction, way of facing and side merged
    const groups = new Map();
    for (const p of r.parts) {
      if (!(p.area > 0) || !(p.u > 0)) continue;
      const kind = p.exposure === 'adjacent' ? 'internal' : p.exposure === 'ground' ? 'ground' : p.kind === 'window' ? 'window' : 'opaque';
      const tilt = Number.isFinite(p.tilt) ? p.tilt : p.kind === 'roof' ? 0 : p.kind === 'floor' ? 180 : 90, az = Number.isFinite(p.az) ? p.az : 0;
      const key = [kind, p.u.toFixed(5), kind === 'internal' || kind === 'ground' ? '' : Math.round(az), Math.round(tilt), kind === 'window' ? (p.g ?? '') : ''].join('|');
      const e = groups.get(key) || { name: p.name, kind, area: 0, u: p.u, tilt, az, g: p.g, parts: 0 };
      e.area += p.area; e.parts++; groups.set(key, e);
    }
    const elements = [...groups.values()].map((e) => {
      if (e.kind === 'window') return { ...e, kappa: 0 };
      if (e.kind === 'internal') return { ...e, kappa: (I.kappaInt * 1000) / 2, mass: 'I' };
      if (e.kind === 'ground') {
        const uIn = 1 / Math.max(1e-3, 1 / e.u - 0.04), Ug = g ? g.uOf(e.u) : e.u, k = I.kappaExt * 1000;
        return { ...e, u: uIn, kappaNodes: [1e6, k / 4, k / 4, k / 4, k / 4], hGround: 1 / Math.max(1e-3, 1 / Ug - 1 / uIn) };
      }
      return { ...e, kappa: I.kappaExt * 1000, mass: 'D', aSol: I.aSol };
    });
    if (!elements.length) { rooms.push({ id: r.id, guid: r.guid, name: r.name, area: r.area, conditioned: false, bare: true }); done++; continue; }
    const model = buildZone({ area: r.area, volume: r.volume, elements });
    const occ = occupied(year, I), people = I.perPerson > 0 ? r.area / I.perPerson : 0;
    const drv = { n, te: year.tdb, hve: new Float64Array(n), phiInt: new Float64Array(n), setH: new Float64Array(n).fill(I.thetaH), setC: new Float64Array(n).fill(I.cooled ? Math.max(I.thetaC, I.thetaH + 0.5) : NaN), el: [] };
    const mVe = new Float64Array(n), gInt = new Float64Array(n), qInf = I.ach * r.volume, qMech = Math.max(I.qSupA, I.qExhA) * r.area;
    for (let i = 0; i < n; i++) {
      const eta = year.tdb[i] < I.thetaH ? I.etaRec : 0, q = occ[i] ? qMech : 0;
      drv.hve[i] = (RHO_C / 3600) * (qInf + q * (1 - eta));
      mVe[i] = (1.2 / 3600) * (qInf + q);
      drv.phiInt[i] = occ[i] ? people * I.wPerson + (I.wLights + I.wEquip) * r.area : I.standby * I.wEquip * r.area;
      gInt[i] = occ[i] ? (people * I.gPerson) / 3.6e6 : 0;
    }
    const closedHours = { n: 0 };
    drv.el = elements.map((e) => {
      if (e.kind === 'ground') return { tVirt: Float64Array.from({ length: n }, (_, i) => tVirtM[year.month[i] - 1]) };
      if (e.kind === 'internal') return {};
      const irr = sunOn(e.az, e.tilt);
      if (e.kind !== 'window') return { irr };
      const gl = F_W * (Number.isFinite(e.g) ? e.g : I.gGlass) * (1 - I.frame) * e.area;
      return { irr, open: irr.map((v) => v * gl), trans: irr.map((v) => { const shut = I.blind === 'closed' || (I.blind === 'auto' && v > I.blindAt); if (shut && v > 0) closedHours.n++; return v * gl * (shut ? I.blindFactor : 1); }) };
    });
    const sim = simulate(model, drv, { warm: 24 * 30 });
    // sums, peaks, the breakdown at the cooling peak
    const mHeat = new Float64Array(12), mCool = new Float64Array(12);
    let heat = 0, cool = 0, pC = 0, iC = -1, pH = 0, iH = -1;
    for (let i = 0; i < n; i++) {
      heat += sim.heat[i]; cool += sim.cool[i]; mHeat[year.month[i] - 1] += sim.heat[i]; mCool[year.month[i] - 1] += sim.cool[i];
      if (sim.cool[i] > pC) { pC = sim.cool[i]; iC = i; } if (sim.heat[i] > pH) { pH = sim.heat[i]; iH = i; }
      total.cool[i] += sim.cool[i]; total.heat[i] += sim.heat[i];
    }
    const split = (s, dr, i) => { const win = dr.el.reduce((a, e) => a + (e.trans ? e.trans[i] : 0), 0), open = dr.el.reduce((a, e) => a + (e.open ? e.open[i] : 0), 0); const sumIn = win + s.int[i] + s.vent[i] + s.cond[i]; return { glazing: win, glazingOpen: open, internal: s.int[i], air: s.vent[i], envelope: s.cond[i], fabric: s.cool[i] - sumIn, tOut: dr.te[i], tAir: s.tAir[i], tOp: s.tOp[i] }; };
    // latent
    let lat = null;
    if (I.humid && hasHum) {
      const L = latent({ n, tAir: sim.tAir, p: year.p, xOut, mVe, gInt, volume: r.volume, rhMin: I.rhMin, rhMax: Math.max(I.rhMax, I.rhMin) });
      let hk = 0, dk = 0, pd = 0, id = -1, ph = 0;
      for (let i = 0; i < n; i++) { hk += L.hum[i]; dk += L.dehum[i]; if (L.dehum[i] > pd) { pd = L.dehum[i]; id = i; } if (L.hum[i] > ph) ph = L.hum[i]; total.dehum[i] += L.dehum[i]; total.hum[i] += L.hum[i]; }
      lat = { humKWh: hk / 1000, dehumKWh: dk / 1000, peakDehum: pd, peakDehumAt: id >= 0 ? stamp(year, id) : null, peakHum: ph, atCoolPeak: iC >= 0 ? L.dehum[iC] : 0 };
    }
    // the design day: the file's hottest day, moved to the typed summer temperature, repeated until it settles
    const dd = { n: 24, te: slice(year.tdb, hot.start, 24).map((v) => v + shift), hve: slice(drv.hve, hot.start, 24), phiInt: slice(drv.phiInt, hot.start, 24), setH: slice(drv.setH, hot.start, 24), setC: slice(drv.setC, hot.start, 24),
      el: drv.el.map((e) => ({ irr: e.irr && slice(e.irr, hot.start, 24), trans: e.trans && slice(e.trans, hot.start, 24), open: e.open && slice(e.open, hot.start, 24), tVirt: e.tVirt && slice(e.tVirt, hot.start, 24) })) };
    const ds = simulate(model, dd, { repeat: true });
    let dP = 0, dI = -1;
    for (let i = 0; i < 24; i++) { total.dayCool[i] += ds.cool[i]; if (ds.cool[i] > dP) { dP = ds.cool[i]; dI = i; } }
    rooms.push({ id: r.id, guid: r.guid, name: r.name, area: r.area, conditioned: true, cooled: !!I.cooled, elements: elements.length,
      heatKWh: heat / 1000, coolKWh: cool / 1000, monthlyHeat: Array.from(mHeat, (v) => v / 1000), monthlyCool: Array.from(mCool, (v) => v / 1000),
      peakCool: pC, peakCoolAt: iC >= 0 ? stamp(year, iC) : null, peakCoolIndex: iC, atPeak: iC >= 0 ? split(sim, drv, iC) : null,
      peakHeat: pH, peakHeatAt: iH >= 0 ? stamp(year, iH) : null, blind: I.blind, blindHours: closedHours.n, latent: lat, humidAsked: !!I.humid,
      day: { peak: dP, hour: dI, at: dI >= 0 ? split(ds, dd, dI) : null, passes: ds.passes } });
    done++;
    if (tick) await tick(done, building.rooms.length, r.name);
  }
  const peakOf = (a) => { let p = 0, at = -1; for (let i = 0; i < a.length; i++) if (a[i] > p) { p = a[i]; at = i; } return [p, at]; };
  const [bc, bci] = peakOf(total.cool), [bh, bhi] = peakOf(total.heat), [bd, bdi] = peakOf(total.dayCool), [bl] = peakOf(total.dehum);
  const cond = rooms.filter((x) => x.conditioned), mH = new Array(12).fill(0), mC = new Array(12).fill(0);
  for (const x of cond) for (let m = 0; m < 12; m++) { mH[m] += x.monthlyHeat[m]; mC[m] += x.monthlyCool[m]; }
  const assumed = ['zone-per-room', 'adjacent-same', 'no-shading', 'year-of-file'];
  if (g) assumed.push('ground-slab');
  if (!building.north) assumed.push('no-north');
  if (cond.some((x) => x.humidAsked) && !hasHum) assumed.push('no-humidity-data');
  return { rooms, assumed,
    building: { area: cond.reduce((s, x) => s + x.area, 0), heatKWh: cond.reduce((s, x) => s + x.heatKWh, 0), coolKWh: cond.reduce((s, x) => s + x.coolKWh, 0), monthlyHeat: mH, monthlyCool: mC,
      coincidentCool: bc, coincidentCoolAt: bci >= 0 ? stamp(year, bci) : null, sumOfPeaksCool: cond.reduce((s, x) => s + x.peakCool, 0), atCoincident: bci >= 0 ? cond.map((x) => ({ guid: x.guid, name: x.name })) : [],
      coincidentHeat: bh, coincidentHeatAt: bhi >= 0 ? stamp(year, bhi) : null, dayCoincident: bd, dayHour: bdi, daySum: cond.reduce((s, x) => s + x.day.peak, 0), peakDehum: bl,
      dehumKWh: cond.reduce((s, x) => s + (x.latent ? x.latent.dehumKWh : 0), 0), humKWh: cond.reduce((s, x) => s + (x.latent ? x.latent.humKWh : 0), 0) },
    day: { month: hot.month, day: hot.day, fileMax: hot.max, shift, max: hot.max + shift, typed: settings.climate.thetaSummer !== null } };
}

/** One room again with its blind forced shut (or open): what the glazing lets in at the peak and what the peak becomes. */
export async function roomWithBlind(building, settings, year, guid, blind) {
  const one = { ...building, rooms: building.rooms.filter((r) => r.guid === guid) };
  const s = { ...settings, rooms: { ...settings.rooms, [guid]: { ...(settings.rooms[guid] || {}), blind } } };
  const r = await hourly(one, s, year);
  return r.rooms[0] || null;
}

export async function calc(building, settings, year, { tick = null } = {}) {
  const h = heating(building, settings, year);
  const hr = year ? await hourly(building, settings, year, { tick }) : null;
  return { heating: h, hourly: hr, weather: year ? { ...year.place, period: year.period.label, design: design(year) } : null };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * calc.js — the low-voltage calculation over the whole tree (0.12 EC.12; DOM-free). calculate(project) → every circuit's row, every board, the
 * device pairs and the problems. It is an aid: nothing here approves an installation.
 *
 * In order:
 *   demand        a load = watts · quantity · its factor; vehicle charging points = min(that, the load-management limit) (IEC 60364-7-722, 722.311: each
 *                 point at its rated current unless load control is used; NOT checked against the standard). A board = the sum of its circuits (P and Q
 *                 added separately) times the board's own diversity factor, which is the person's figure. Three-phase feeders are taken as balanced.
 *   design current  Ib = S / (√3 · U) three-pole, S / U otherwise (U line to line for two poles, line to neutral for one)
 *   cable         cable.js: Iz = It · factors on the person's table; Ib ≤ In ≤ Iz; I2 ≤ 1.45 · Iz. No size given = the smallest that passes capacity and drop.
 *   voltage drop  cable.js dropVolts at the conductor's highest working temperature; percent of the circuit's own voltage, added up from the source
 *                 (for a balanced feeder the percent of line-to-line and of line-to-neutral voltage are the same number)
 *   short circuit lib/network/shortcircuit.js (symmetrical components on Zbus) for a three-phase supply, one bus per board and circuit end:
 *                   highest   three-phase at each board, voltage factor c_max, conductors at 20 °C                        I"k3 = c · U / (√3 · |Z1|)
 *                   lowest    line to protective conductor at the end of each circuit, c_min, conductors at their highest working temperature
 *                             I"k1 = √3 · c · U / |Z1 + Z2 + Z0|, the zero-sequence path of a cable = Z1 + 3 · Z(protective conductor)      (IEC 60909-0)
 *                 supply: a transformer ZT = uk · U² / S, RT = Pk · U² / S², in series with the network in front of it ZQ = 1.1 · U² / Sk (X = 0.995 Z, R = 0.1 X;
 *                 IEC 60909-0, 6.2; NOT checked against the standard); the transformer is taken as delta-star: Z0 = ZT. The correction factor KT of
 *                 IEC 60909-0 is NOT applied. Or a stated supply: Z from the highest and lowest fault current and the earth-fault current at the origin.
 *                 TT system: the earth-fault current is c_min · U0 / |Z1 + RA + RB| (the fault loop closes through the two earth electrodes).
 *                 Single-phase supply: the same sums done directly (line + neutral for the highest, line + protective conductor for the lowest).
 *                 `closed` on every row is the plain sum of impedances along the path: the test checks the network solver against it.
 *   disconnection the device's latest tripping time at the lowest fault current against the limit (a residual current device, if the circuit has one
 *                 and the fault current reaches its rating, is taken at the settings' time)
 *   withstand     t ≤ (k · S / I)² for the line and the protective conductor at the lowest and the highest fault current; where the device trips
 *                 inside 0.1 s the time formula does not hold and its let-through energy (the maker's figure, device.i2t) is compared with k²S² instead,
 *                 or, with no figure, the circuit is marked "check the let-through energy" with the k²S² it must stay under
 *   selectivity   lib/network/protection.js coordinate(): the device upstream at its EARLIEST against this one at its LATEST, from where this one surely
 *                 trips up to the highest fault current at its board. The limit is the first current where the one upstream may trip first.
 *   arc flash     arcflash.js at each board (three-phase supplies only), cleared by the device that feeds the board.
 */
import { buildZbus, fault } from '../network/shortcircuit.js';
import { coordinate } from '../network/protection.js';
import { cleanProject } from './model.js';
import { rPerM, tempFactor, parseCapacity, capacityInUse, dropVolts, pickSize, withstandK, INSULATION, X_DEFAULT } from './cable.js';
import { curves } from './devices.js';
import { arcFlash } from './arcflash.js';
import { applyRoutes } from './trayfill.js';
import { supplyVolts, allowedSize } from './systems.js';

const SQ3 = Math.sqrt(3);
const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]], cmag = (a) => Math.hypot(a[0], a[1]), cmulk = (a, k) => [a[0] * k, a[1] * k];
/** A complex impedance of magnitude z with X/R = xr. */
const zOf = (z, xr) => { const r = z / Math.sqrt(1 + xr * xr); return [r, r * xr]; };

/** The supply's impedances in ohms at the low-voltage side. → { z1max, z1min, z0max, z0min, loopMin (single phase: line + earth loop) } */
export function sourceImpedance(src, S) {
  const U = src.volts;
  if (src.phases === 1) {
    const xr = src.xr || 1, ik = src.ikMaxA || 6000, ikMin = src.ikMinA || ik, ik1 = src.ik1A || ikMin;
    return { single: true, loopMax: zOf(S.cMax * U / ik, xr), loopMin: zOf(S.cMin * U / ikMin, xr), earthMin: zOf(S.cMin * U / ik1, xr) };
  }
  if (src.kind === 'grid') {
    const xr = src.xr || 1, ik = src.ikMaxA || 10000, ikMin = src.ikMinA || ik, ik1 = src.ik1A || ikMin;
    const z1max = zOf(S.cMax * U / (SQ3 * ik), xr), z1min = zOf(S.cMin * U / (SQ3 * ikMin), xr);
    // earth fault at the origin: I = √3 · c · U / |2 Z1 + Z0|  →  |Z0| = √3 · c · U / I − 2 |Z1| (same angle)
    const z0m = Math.max(1e-9, SQ3 * S.cMin * U / ik1 - 2 * cmag(z1min));
    return { z1max, z1min, z0max: z1max, z0min: zOf(z0m, xr) };
  }
  const Sva = src.kva * 1000, zt = src.ukPct / 100 * U * U / Sva, rt = src.pkW ? Math.min(zt, src.pkW * 1000 * U * U / (Sva * Sva)) : zt / Math.sqrt(1 + 9), xt = Math.sqrt(Math.max(0, zt * zt - rt * rt));   // no loss figure: X/R = 3
  let q = [0, 0];
  if (src.upstreamMVA) { const zq = 1.1 * U * U / (src.upstreamMVA * 1e6), xq = 0.995 * zq; q = [0.1 * xq, xq]; }
  const z1 = cadd(q, [rt, xt]);
  return { z1max: z1, z1min: z1, z0max: [rt, xt], z0min: [rt, xt] };
}

export function calculate(input) {
  const p = cleanProject(input), S = p.settings, src = p.source, problems = [], notes = [];
  const prob = (code, severity, about, vars = {}) => problems.push({ code: 'lowvolt.' + code, key: 'lowvolt.p.' + code, severity, about, vars });
  // 0.12 EC.5.2: routed lengths and grouping factors from the cable routes, before anything is worked out
  const routes = applyRoutes(p);
  for (const q of routes.problems) prob(q.code, q.code === 'groupbad' || q.code === 'routemissing' ? 'warning' : 'error', q.about, q.vars);
  const three = src.phases === 3, U = src.volts, U0 = three ? U / SQ3 : U, TT = src.earthing === 'TT';
  const tables = new Map(p.tables.map((t) => [t.id, { ...t, parsed: parseCapacity(t.text) }]));
  const boards = new Map(p.boards.map((b) => [b.id, { ...b, circuits: [], feeder: null, level: 0, P: 0, Q: 0 }]));
  const rows = new Map();
  for (const c of p.circuits) {
    const b = boards.get(c.board);
    if (!b) { prob('noboard', 'error', c.id, { name: c.name || c.number }); continue; }
    rows.set(c.id, { id: c.id, c, board: b.id, name: c.name, number: c.number, issues: [], status: 'ok' });
    b.circuits.push(c);
  }
  // the tree: a board hangs on the source or on a circuit; a board no path reaches is reported and left out
  for (const b of boards.values()) { const f = rows.get(b.fedFrom); if (f) { if (f.c.feeds && f.c.feeds !== b.id) prob('feedtwo', 'warning', f.id, { name: f.name }); f.c.feeds = b.id; b.feeder = f.c; } else if (b.fedFrom !== src.id) { prob('nofeed', 'error', b.id, { name: b.name }); b.fedFrom = src.id; } }
  for (const r of rows.values()) if (r.c.feeds && (!boards.has(r.c.feeds) || boards.get(r.c.feeds).feeder !== r.c)) r.c.feeds = null;
  const order = [], seen = new Set();
  const visit = (b, level) => { if (seen.has(b.id)) return; seen.add(b.id); b.level = level; order.push(b); for (const c of b.circuits) if (c.feeds) visit(boards.get(c.feeds), level + 1); };
  for (const b of boards.values()) if (!b.feeder) visit(b, 0);
  for (const b of boards.values()) if (!seen.has(b.id)) { prob('loop', 'error', b.id, { name: b.name }); for (const c of b.circuits) rows.delete(c.id); }
  const flag = (r, code, severity, vars = {}) => { r.issues.push(code); if (severity === 'error') r.status = 'fail'; else if (severity === 'warning' && r.status === 'ok') r.status = 'warn'; prob(code, severity, r.id, { name: r.name || r.number, ...vars }); };

  // ---- demand, from the ends up
  for (const b of [...order].reverse()) {
    let P = 0, Q = 0;
    for (const c of b.circuits) {
      const r = rows.get(c.id); let cp = 0, cq = 0, ev = null;
      for (const l of c.loads) {
        let w = l.watts * l.qty * l.factor;
        if (l.kind === 'ev') { const full = l.watts * l.qty; const d = l.managedW ? Math.min(w, l.managedW) : w; ev = { points: (ev ? ev.points : 0) + l.qty, installedW: (ev ? ev.installedW : 0) + full, demandW: (ev ? ev.demandW : 0) + d, managed: !!l.managedW && l.managedW < w }; w = d; }
        cp += w; cq += w * Math.tan(Math.acos(l.pf));
      }
      if (c.feeds) { const sub = boards.get(c.feeds); cp += sub.P; cq += sub.Q; }
      r.P = cp; r.Q = cq; r.S = Math.hypot(cp, cq); r.pf = r.S > 0 ? cp / r.S : 1; r.ev = ev;
      P += cp; Q += cq;
    }
    b.installedP = P; b.P = P * b.diversity; b.Q = Q * b.diversity;
  }

  // ---- design current, cable, voltage drop, from the source down
  const hot = (k) => INSULATION[k.insulation].maxC;
  const systems = new Map(p.systems.map((x) => [x.id, x])), wires = new Map(p.wireTypes.map((x) => [x.id, x]));
  for (const b of order) {
    b.dropPct = b.feeder ? rows.get(b.feeder.id).dropTotalPct : 0;
    // the board's own system gives its circuits their voltages; the fault currents below stay those of the one supply
    const sys = systems.get(b.system), bU = sys ? (sys.voltsLL || sys.voltsLN) : U, bU0 = sys ? sys.voltsLN : U0, bThree = sys ? sys.phases === 3 : three;
    if (sys && (sys.phases !== src.phases || Math.abs(supplyVolts(sys) - src.volts) >= 0.5)) prob('systemsupply', 'warning', b.id, { name: b.name, volts: supplyVolts(sys), supply: src.volts });
    for (const c of b.circuits) {
      const r = rows.get(c.id), k = c.cable, cv = curves(c.device);
      r.phases = c.poles === 3 ? 3 : 1;
      if (c.poles === 3 && !bThree) flag(r, 'poles', 'error');
      r.volts = c.poles === 1 ? bU0 : bU;
      r.ib = r.S / (r.phases === 3 ? SQ3 * r.volts : r.volts);
      r.ibDesign = r.ib * S.loadFactor;
      r.in = c.device.kind === 'table' ? (c.device.ratingA || (cv.ok ? cv.pickup : null)) : c.device.ratingA;
      r.i2 = cv.ok ? (c.device.i2x && r.in ? c.device.i2x * r.in : cv.i2) : null;
      r.device = cv;
      const tb = tables.get(k.table), tRows = tb && tb.parsed.rows.length ? tb.parsed.rows : null, wire = wires.get(k.wireType) || null, sizes = wire && wire.sizes.length ? wire : null;
      r.wireType = wire ? wire.name : ''; r.system = b.system;
      const ambient = k.ambientC ?? S.ambientC, kTemp = tempFactor(k.insulation, ambient, tb ? tb.refC : S.tableRefC);
      r.kTemp = kTemp; r.kTotal = kTemp * k.kGroup * k.kOther * k.parallel; r.table = tb ? tb.name : ''; r.tableCite = tb ? tb.cite : '';
      const x = k.xMohmPerM !== null ? k.xMohmPerM / 1000 : X_DEFAULT, limit = c.maxDropPct || S.maxDropPct;
      r.x = x; r.dropLimitPct = limit; r.lengthM = k.lengthM; r.material = k.material; r.insulation = k.insulation; r.parallel = k.parallel;
      let mm2 = k.sizeMm2; r.picked = false;
      if (!mm2) {
        const pick = pickSize({ allowed: sizes ? (a) => allowedSize(sizes, a) : null, sizes: sizes ? sizes.sizes : null, rows: tRows, need: r.in || r.ibDesign, i2: r.i2 || 0, amps: r.ib, lengthM: k.lengthM, volts: r.volts, phases: r.phases, pf: r.pf, material: k.material, tempC: hot(k), x, kTemp, kGroup: k.kGroup, kOther: k.kOther, parallel: k.parallel, maxDropPct: limit, roomPct: S.maxDropPct - b.dropPct });
        if (pick) { mm2 = pick.mm2; r.picked = true; } else flag(r, 'nosize', 'error');
      }
      r.mm2 = mm2 || null; r.peMm2 = mm2 ? (k.peMm2 || mm2) : null;
      const inList = sizes && mm2 ? allowedSize(sizes, mm2) : null; r.sizeLabel = inList ? inList.label : '';
      if (sizes && mm2 && !inList) flag(r, 'wiresize', 'warning', { size: Math.round(mm2 * 100) / 100, wire: wire.name });
      if (mm2) {
        const cap = capacityInUse({ rows: tRows, mm2, kTemp, kGroup: k.kGroup, kOther: k.kOther, parallel: k.parallel });
        r.it = cap.it; r.iz = cap.iz; r.capacityChecked = cap.iz !== null;
        r.dropV = dropVolts({ amps: r.ib, lengthM: k.lengthM, r: rPerM(k.material, mm2, hot(k)), x, pf: r.pf, phases: r.phases, parallel: k.parallel });
        r.dropPct = r.volts > 0 ? r.dropV / r.volts * 100 : 0;
      } else { r.it = r.iz = null; r.capacityChecked = false; r.dropV = 0; r.dropPct = 0; }
      r.dropTotalPct = b.dropPct + r.dropPct;
      if (!cv.ok) flag(r, cv.why === 'points' ? 'nopoints' : 'nodevice', 'warning');
      else if (r.in && r.ibDesign > r.in + 1e-9) flag(r, 'overload', 'error', { ib: r.ibDesign, in: r.in });
      if (mm2 && !tRows) { if (p.tables.length) flag(r, 'notable', 'info'); }
      else if (mm2 && r.iz === null) flag(r, 'nosizeintable', 'warning', { size: mm2, table: r.table });
      else if (mm2) {
        const need = r.in || r.ibDesign;
        if (r.iz + 1e-9 < need) flag(r, 'capacity', 'error', { iz: r.iz, need });
        else if (r.i2 && r.i2 > 1.45 * r.iz + 1e-9) flag(r, 'i2', 'error', { i2: r.i2, limit: 1.45 * r.iz });
      }
      if (kTemp === 0) flag(r, 'ambient', 'error', { ambient });
      if (r.dropTotalPct > limit + 1e-9) flag(r, 'drop', 'error', { pct: r.dropTotalPct, limit });
      if (!(k.lengthM > 0)) flag(r, 'nolength', 'warning');
    }
  }

  // ---- short circuit
  const Z = sourceImpedance(src, S);
  const node = (b) => (b.feeder ? 'e:' + b.feeder.id : 'src');
  const seg = (r, tempC) => { const k = r.c.cable, L = Math.max(k.lengthM, 1e-3) / k.parallel; return { line: [rPerM(k.material, r.mm2, tempC) * L, r.x * L], pe: [rPerM(k.material, r.peMm2, tempC) * L, r.x * L] }; };
  // the plain sums along each path (also the whole answer for a single-phase supply)
  const path = new Map([['src', { l20: [0, 0], lHot: [0, 0], peHot: [0, 0] }]]);
  for (const b of order) for (const c of b.circuits) {
    const r = rows.get(c.id), up = path.get(node(b));
    if (!r.mm2 || !up) continue;
    const a = seg(r, 20), h = seg(r, hot(c.cable));
    path.set('e:' + c.id, { l20: cadd(up.l20, a.line), lHot: cadd(up.lHot, h.line), peHot: cadd(up.peHot, h.pe) });
  }
  const closedAt = (n) => {
    const q = path.get(n); if (!q) return null;
    if (Z.single) return { ikMax: S.cMax * U / cmag(cadd(Z.loopMax, cmulk(q.l20, 2))), ik1Min: S.cMin * U / cmag(TT ? cadd(cadd(Z.loopMin, q.lHot), [src.ra + src.rb, 0]) : cadd(cadd(Z.earthMin, q.lHot), q.peHot)), xr: (Z.loopMax[1] + 2 * q.l20[1]) / Math.max(1e-12, Z.loopMax[0] + 2 * q.l20[0]) };
    const z1 = cadd(Z.z1max, q.l20), z1m = cadd(Z.z1min, q.lHot);
    const loop = TT ? cadd(z1m, [src.ra + src.rb, 0]) : cmulk(cadd(cadd(cmulk(z1m, 2), cadd(Z.z0min, q.lHot)), cmulk(q.peHot, 3)), 1 / 3);
    return { ikMax: S.cMax * U / (SQ3 * cmag(z1)), ik1Min: S.cMin * U0 / cmag(loop), xr: z1[1] / Math.max(1e-12, z1[0]) };
  };
  const at = new Map();   // node → { ikMax, ip, ik1Min, closed }
  if (Z.single) { for (const n of path.keys()) { const c = closedAt(n), kappa = 1.02 + 0.98 * Math.exp(-3 / Math.max(c.xr, 1e-9)); at.set(n, { ikMax: c.ikMax, ip: kappa * Math.SQRT2 * c.ikMax, ik1Min: c.ik1Min, closed: c }); } }
  else {
    const zb = U * U / 1e6, pu = (z) => [z[0] / zb, z[1] / zb], mk = (which) => ({ baseMVA: 1, buses: [{ id: 'src', kV: U / 1000 }], branches: [], sources: [{ bus: 'src', z1: pu(which === 'max' ? Z.z1max : Z.z1min), z0: pu(which === 'max' ? Z.z0max : Z.z0min) }] });
    const sMax = mk('max'), sMin = mk('min');
    for (const b of order) for (const c of b.circuits) {
      const r = rows.get(c.id); if (!r.mm2 || !path.has(node(b))) continue;
      const a = seg(r, 20), h = seg(r, hot(c.cable)), id = 'e:' + c.id;
      sMax.buses.push({ id, kV: U / 1000 }); sMin.buses.push({ id, kV: U / 1000 });
      sMax.branches.push({ id: c.id, from: node(b), to: id, z1: pu(a.line), z0: pu(cadd(a.line, cmulk(a.pe, 3))) });
      sMin.branches.push({ id: c.id, from: node(b), to: id, z1: pu(h.line), z0: pu(cadd(h.line, cmulk(h.pe, 3))) });
    }
    const zMax = buildZbus(sMax), zMin = buildZbus(sMin);
    for (const bus of sMax.buses) {
      const f3 = fault(sMax, zMax, { type: '3ph', at: bus.id, c: S.cMax }), closed = closedAt(bus.id);
      let ik1Min = null;
      if (TT) { const k = zMin.idx.get(bus.id), z1 = cmulk(zMin.Z1[k][k], zb); ik1Min = S.cMin * U0 / cmag(cadd(z1, [src.ra + src.rb, 0])); }
      else { const f1 = fault(sMin, zMin, { type: 'lg', at: bus.id, c: S.cMin }); ik1Min = f1.ok ? f1.Ik : null; }
      at.set(bus.id, { ikMax: f3.ok ? f3.Ik : null, ip: f3.ok ? f3.ip : null, ik1Min, closed });
    }
  }
  for (const b of order) { const a = at.get(node(b)) || {}; b.ikMax = a.ikMax ?? null; b.ip = a.ip ?? null; b.ik1Min = a.ik1Min ?? null; b.closed = a.closed || null; }

  // ---- protection: breaking duty, disconnection, withstand
  for (const b of order) for (const c of b.circuits) {
    const r = rows.get(c.id), e = at.get('e:' + c.id) || {}, cv = r.device;
    r.ikMaxBoard = b.ikMax; r.ipBoard = b.ip; r.ikMaxEnd = e.ikMax ?? null; r.ik1Min = e.ik1Min ?? null; r.closed = e.closed || null;
    r.final = c.final === null ? (!c.feeds && (r.in || 0) <= S.finalMaxA) : c.final;
    r.tLimit = TT ? (r.final ? S.ttFinalS : S.ttDistS) : (r.final ? S.tFinalS : S.tDistS);
    if (c.device.icuKA && b.ikMax !== null && b.ikMax > c.device.icuKA * 1000 + 1e-6) flag(r, 'breaking', 'error', { ik: b.ikMax, icu: c.device.icuKA * 1000 });
    if (!cv.ok || r.ik1Min === null) { r.tTrip = null; continue; }
    let t = cv.slow(r.ik1Min); r.byRcd = false;
    if (c.rcdMa && r.ik1Min >= c.rcdMa / 1000 && S.rcdS < t) { t = S.rcdS; r.byRcd = true; }
    r.tTrip = t;
    if (!(t <= r.tLimit + 1e-9)) flag(r, Number.isFinite(t) ? 'disconnect' : 'notrip', 'error', { t, limit: r.tLimit, ik: r.ik1Min });
    const k = withstandK(c.cable.material, c.cable.insulation), par = c.cable.parallel;
    const check = (I, mm2, code) => {
      if (!(I > 0) || !mm2) return null;
      const k2s2 = Math.pow(k * mm2 * par, 2), tw = k2s2 / (I * I), td = r.byRcd && I === r.ik1Min ? t : cv.slow(I);
      if (td <= tw + 1e-9) return tw;
      if (td <= 0.1 + 1e-12) {
        // inside 0.1 s the time formula does not hold (IEC 60364-4-43, 434.5.2): the device's let-through energy I²t must stay under k²S², and that is its maker's figure
        if (c.device.i2t) { if (c.device.i2t > k2s2 + 1e-6 && !r.issues.includes(code)) flag(r, code, 'error', { t: td, limit: tw, ik: I }); }
        else { r.letThroughMax = Math.min(r.letThroughMax ?? Infinity, k2s2); if (!r.issues.includes('letthrough')) flag(r, 'letthrough', 'info', { k2s2: r.letThroughMax, ik: I }); }
        return tw;
      }
      if (!r.issues.includes(code)) flag(r, code, 'error', { t: td, limit: tw, ik: I });
      return tw;
    };
    r.tWithstandMin = check(r.ik1Min, r.mm2, 'withstand');
    r.tWithstandMax = check(r.ikMaxBoard, r.mm2, 'withstand');
    check(r.ik1Min, r.peMm2, 'withstandpe');
  }

  // ---- selectivity: each device against the one upstream of it
  const pairs = [];
  for (const b of order) {
    const upDev = b.feeder ? rows.get(b.feeder.id).device : (src.device ? curves(src.device) : null), upName = b.feeder ? (b.feeder.name || b.feeder.number) : src.name, upId = b.feeder ? b.feeder.id : src.id;
    b.upDevice = upDev && upDev.ok ? upDev : null;
    if (!b.upDevice || !(b.ikMax > 0)) continue;
    for (const c of b.circuits) {
      const r = rows.get(c.id), dn = r.device; if (!dn.ok) continue;
      const lo = dn.i2, hi = b.ikMax; if (!(hi > lo)) continue;
      const currents = Array.from({ length: 80 }, (_, i) => lo * Math.pow(hi / lo, i / 79));
      const g = coordinate(upDev.fast, dn.slow, currents, { cti: S.marginS, upId, downId: c.id });
      const bad = g.rows.find((x) => Number.isFinite(x.down) && !x.ok);
      let limitA = null;
      if (bad) { let a = g.rows[Math.max(0, g.rows.indexOf(bad) - 1)].I, z = bad.I; if (a === z) a = lo * 0.999; for (let i = 0; i < 50; i++) { const m = Math.sqrt(a * z), tu = upDev.fast(m), td = dn.slow(m); if (Number.isFinite(td) && Number.isFinite(tu) && tu - td < S.marginS) z = m; else a = m; } limitA = z; }
      const verdict = !bad ? 'full' : limitA <= lo * 1.001 ? 'none' : 'partial';
      r.selectivity = { up: upId, upName, verdict, limitA, toA: hi };
      pairs.push({ down: c.id, downName: r.name || r.number, up: upId, upName, verdict, limitA, fromA: lo, toA: hi });
      if (verdict !== 'full') flag(r, verdict === 'none' ? 'selnone' : 'selpartial', 'warning', { up: upName, limit: limitA, ik: hi });
    }
  }

  // ---- arc flash at each board
  const arc = [];
  for (const b of order) {
    if (!three || !(b.ikMax > 0)) { b.arc = null; continue; }
    const res = arcFlash({ ibfKA: b.ikMax / 1000, kV: U / 1000, equipment: b.equipment || S.arcEquipment, distanceMm: S.arcDistanceMm, grounded: S.arcGrounded && !TT ? true : S.arcGrounded, clearing: b.upDevice ? (I) => b.upDevice.slow(I) : null, maxTimeS: S.arcMaxS });
    b.arc = res.ok ? { ...res, noDevice: !b.upDevice } : null;
    if (b.arc) arc.push({ board: b.id, name: b.name, ...b.arc });
  }
  if (!three) notes.push({ key: 'lowvolt.note.arc1ph' });
  if (!p.tables.length) notes.push({ key: 'lowvolt.note.notable' });
  for (const t of tables.values()) if (t.parsed.errors.length) prob('tablelines', 'warning', t.id, { name: t.name, n: t.parsed.errors.length, line: t.parsed.errors[0].line });

  const outBoards = order.map((b) => ({ id: b.id, name: b.name, tag: b.tag, level: b.level, fedFrom: b.fedFrom, feeder: b.feeder ? b.feeder.id : null, installedW: b.installedP, demandW: b.P, demandVar: b.Q, diversity: b.diversity, dropPct: b.dropPct, ikMax: b.ikMax, ip: b.ip, ik1Min: b.ik1Min, closed: b.closed, arc: b.arc, circuits: b.circuits.map((c) => c.id) }));
  const outRows = []; for (const b of order) for (const c of b.circuits) { const r = rows.get(c.id); const { c: _c, ...rest } = r; outRows.push({ ...rest, poles: c.poles, phase: c.phase, feeds: c.feeds, rcdMa: c.rcdMa, deviceKind: c.device.kind, curve: c.device.curve }); }
  return { project: p, routes, source: { ...src, impedance: Z, volts0: U0 }, boards: outBoards, circuits: outRows, pairs, arc, problems, notes, totals: { demandW: order.filter((b) => !b.feeder).reduce((s, b) => s + b.P, 0), demandVar: order.filter((b) => !b.feeder).reduce((s, b) => s + b.Q, 0) } };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * spray.js — the spraying sequence of a sprayed dome as editable data (0.12 DOME.7, lane bars-spray). Host-free; m, m², m³, kg, hours.
 *
 * The steps, in order: inflate the form (a note, no quantity); foam in passes of a typed thickness; the bar mat hung on the foam (a note with the steel's
 * weight when bars are typed); concrete in layers: a first thin layer that embeds the bars, then build-up layers of a typed thickness until the crown
 * thickness is reached, then the thickening toward the base sprayed in further layers that reach only as high as the concrete there is still thinner than
 * the design (a layer reaches up to the height where the design thickness is greater than what has been sprayed so far: the lower passes).
 *
 * THE FIGURES (a person's own; nothing is from a standard; every box may be left empty):
 *   sprayFoamPass       foam thickness a pass, mm. Empty = 25 mm, a STARTING FIGURE, not from a standard.
 *   sprayFirst          the first concrete layer, mm. Empty = 20 mm, a starting figure, not from a standard.
 *   sprayPass           the build-up layers, mm. Empty = 30 mm, a starting figure, not from a standard.
 *   sprayConcreteWaste  rebound and waste of the concrete, per cent of the volume in place. Empty = the dome's own `waste` allowance.
 *   sprayFoamWaste      overspray of the foam, per cent. Empty = 0.
 *   sprayFoamDensity    the foam's density, kg/m³. Empty = the foam's weight is not given (no figure is assumed).
 *   sprayFoamRate       foam area sprayed an hour, m²/h. Empty = no foam time.
 *   sprayConcreteRate   concrete sprayed an hour, m³/h of the volume to order. Empty = no concrete time.
 *   sprayWait           hours between one layer and the next of the same material. Empty = none.
 * With no rate and no wait typed, no time is shown at all.
 *
 * HOW THE QUANTITIES ARE SHARED. The engine's totals are the truth (quantities.js: foam volume, shell + stem concrete volume, the same × (1 + waste)). Each
 * layer takes a share of the total in proportion to its covered area × its thickness; the covered area of a layer is the part of the form's surface where the
 * design thickness is greater than the concrete already sprayed (exact from the meridian for a round dome; for a torus, oval, long plan or joined domes
 * the thickness is taken to fall straight with height and the area share with it: approximate, and said). So the volumes in place add up to the engine's
 * numbers exactly. Openings are taken out in proportion.
 * 0.12 DOME.11 (rebar lane): the covered areas of an OVAL, a LONG plan and JOINED domes are exact too, from the surface's own area integral (surface.js
 * walk + patchIntegral on the form, as the engine's quantities are): the part of each dome's form below the height at which its own design thickness is
 * still greater than what has been sprayed (the unit's own rise for a joined dome), cut by the seam and the openings, the stem walls always covered. A ring
 * (torus) stays approximate, and says so.
 */
import { meridian, offsetCurve } from './geometry.js';
import { offsetSurface, walk, patchIntegral } from './surface.js';
import { openingRegion } from './freebuild.js';
import { seamKeep } from './joined.js';

export const SPRAY_FIELDS = ['sprayFoamPass', 'sprayFirst', 'sprayPass', 'sprayConcreteWaste', 'sprayFoamWaste', 'sprayFoamDensity', 'sprayFoamRate', 'sprayConcreteRate', 'sprayWait'];
export const SPRAY_START = { sprayFoamPass: 25, sprayFirst: 20, sprayPass: 30 };
const LIMITS = {
  sprayFoamPass: [5, 400], sprayFirst: [5, 300], sprayPass: [5, 300], sprayConcreteWaste: [0, 60], sprayFoamWaste: [0, 60], sprayFoamDensity: [5, 500],
  sprayFoamRate: [0.1, 5000], sprayConcreteRate: [0.01, 500], sprayWait: [0, 240],
};
/** The raw input → { values (0 = not typed, except the three starting figures), problems: [{ field, why, lo, hi }], typed, from: { field: 'yours' | 'start' } }. */
export function cleanSprayInput(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, values = {}, problems = [], typed = [], from = {};
  for (const k of SPRAY_FIELDS) {
    const v = src[k], [lo, hi] = LIMITS[k];
    if (v === undefined || v === null || v === '') { values[k] = SPRAY_START[k] || 0; if (SPRAY_START[k]) from[k] = 'start'; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) { values[k] = SPRAY_START[k] || 0; problems.push({ field: k, why: 'range', lo, hi }); if (SPRAY_START[k]) from[k] = 'start'; } else { values[k] = n; typed.push(k); from[k] = 'yours'; }
  }
  return { values, problems, typed, from };
}

/**
 * The covered area (mm²) of a free shape when the concrete sprayed is a total of c thick: for each unit, the dome form below the height (above its own
 * springline) where its design thickness shell + thicken (1 − z / H) is still greater than c, with the seam and the openings cut out, plus its stem wall.
 * An integral over the kept domain of the form surface (the same walk and patch integral the builder's quantities use).
 */
function freeCover(built, d) {
  const infos = built.layout.infos, units = infos.map((i) => i.unit), kept = built.layout.kept || [];
  const part = (unit, ui, partName, zs) => {
    const surf = unit.surface(partName), X = offsetSurface(surf, () => 0).X, others = units.filter((u) => u !== unit), seam = others.length ? seamKeep(others) : null;
    const regions = ui === 0 ? kept.map((o) => openingRegion(unit, o, surf)) : [];
    const hz = zs === Infinity ? null : zs + unit.hs;
    const keep = (u, s) => {
      let g = Infinity; const p = surf.P(u, s);
      if (seam) g = seam(p);
      for (const f of regions) { const v = f(u, s) - 1e-5; if (v < g) g = v; }
      if (hz !== null) g = Math.min(g, hz - p[2]);
      return g;
    };
    const nodesU = unit.uNodes(unit.kind === 'long' ? 160 : 120).slice(0, -1);
    const NS = partName === 'stem' ? 8 : 48, rows = Array.from({ length: NS + 1 }, (_, j) => j / NS);
    const zq = [0, 0];
    const sAt = (z) => { let lo = 0, hi = 1; for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; surf.zn(0, mid, zq); if (zq[0] < z) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    if (hz !== null && hz > unit.hs && hz < unit.top) rows.push(sAt(hz));
    for (const o of ui === 0 ? kept : []) for (const z of [o.sill, o.head]) { if (partName === 'stem' && z > 0 && z < unit.hs) rows.push(z / unit.hs); if (partName === 'dome' && z > unit.hs && z < unit.top) rows.push(sAt(z)); }
    rows.sort((a, b) => a - b);
    const uniq = rows.filter((v, k) => k === 0 || v - rows[k - 1] > 1e-7);
    const extraU = []; for (const o of ui === 0 ? kept : []) { for (const a of [o.a0, o.a1]) { const n = 720; let prev = null; for (let i = 0; i <= n; i++) { const p = surf.P(i / n, 0); let da = Math.atan2(p[1] - unit.cy, p[0] - unit.cx) - a; da -= 2 * Math.PI * Math.round(da / (2 * Math.PI)); if (prev !== null && prev <= 0 && da > 0 && Math.abs(da - prev) < 3) { extraU.push((i - 0.5) / n); break; } prev = da; } } }
    const nu = nodesU.concat(extraU).sort((a, b) => a - b).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9).concat([1]);
    const dom = walk(nu, uniq, keep, surf.closedTop);
    return patchIntegral(dom, X).area;
  };
  return (c) => {
    let total = 0;
    units.forEach((unit, ui) => {
      const zs = c <= d.shell + 1e-9 || d.thicken <= 0 ? Infinity : Math.max(0, unit.H * (1 - (c - d.shell) / d.thicken));
      if (unit.hs > 0) total += part(unit, ui, 'stem', Infinity);
      total += part(unit, ui, 'dome', zs);
    });
    return total;
  };
}

/** The area (mm²) of the form between the springline and the height z (above it), by frustums on a sampled curve; z beyond the crown = all of it. */
function areaBelow(curve, z) {
  let s = 0;
  for (let i = 1; i < curve.length; i++) {
    let [r0, z0] = curve[i - 1], [r1, z1] = curve[i];
    if (z0 >= z) break;
    if (z1 > z) { const u = (z - z0) / (z1 - z0); r1 = r0 + u * (r1 - r0); z1 = z; }
    s += Math.PI * (r0 + r1) * Math.hypot(r1 - r0, z1 - z0);
  }
  return s;
}

/**
 * The sequence of a design. d = a resolved design, built = build() output, q = quantities() output, rb = the rebar() result or null, inp = cleanSprayInput(raw).
 * → { steps: [{ id, kind: 'form' | 'foam' | 'mat' | 'concrete', n, area (m²), thickness (mm), volume (m³ in place), order (m³), weight (kg), runWeight (kg),
 *     runVolume (m³ in place), hours (null when no time is shown), wait, note?, approx? }], totals { foam, concrete, order, orderFoam, weight, hours | null },
 *     approx (bool), input, remarks }
 */
export function spray(d, built, q, rb, inp) {
  const v = inp.values, remarks = [], M = built.metrics, byId = q.byId;
  const foamV = byId['foam.volume'] || 0, shellV = (byId['concrete.shell'] || 0) + (byId['concrete.stem'] || 0);
  const cw = inp.typed.includes('sprayConcreteWaste') ? v.sprayConcreteWaste / 100 : d.waste, fw = v.sprayFoamWaste / 100;
  const round = (d.shape === 'sphere' || d.shape === 'ellipse') && (!d.plan || d.plan === 'round') && !(Array.isArray(d.joined) && d.joined.length);
  const hs = d.stem, H = d.height, thicken = d.thicken, shell = d.shell, tf = d.foam;
  const open = M.formArea > 0 ? Math.max(0, (M.formArea - M.openForm) / M.formArea) : 1, stemArea = Math.PI * d.diameter * hs;
  // the covered area when the concrete is a total of c thick: the whole dome until the crown's thickness, then only as high as the design is thicker than c
  let form = null;
  if (round) { try { form = offsetCurve(meridian(d), 0, 512).filter((p) => p[1] >= -1e-9); } catch { form = null; } }
  const freeCov = !round && d.shape !== 'torus' && built.layout && built.layout.infos ? freeCover(built, d) : null;
  const approx = !form && !freeCov;
  if (approx) remarks.push({ code: 'approx', vars: {} });
  const zStar = (c) => (c <= shell + 1e-9 || thicken <= 0 ? H : Math.max(0, H * (1 - (c - shell) / thicken)));
  const coveredArea = (c) => {
    const z = zStar(c);
    if (z >= H - 1e-9) return M.formArea * open;
    if (freeCov) return freeCov(c);
    // the stem wall is as thick as the base: always covered while c is within its thickness
    const dome = form ? areaBelow(form, z) : (M.formArea - stemArea) * (z / H);
    return (dome + (hs > 0 ? stemArea : 0)) * open;
  };
  const steps = [];
  steps.push({ id: 'form', kind: 'form', n: 0, area: 0, thickness: 0, volume: 0, order: 0, weight: 0, note: 'inflate' });
  // ---- foam: passes of the typed thickness (the last one takes what is left)
  const foamArea = d.foam > 0 ? (M.formArea - M.openForm) / 1e6 : 0;
  if (d.foam > 0) {
    const n = Math.ceil(tf / v.sprayFoamPass - 1e-9);
    for (let k = 0; k < n; k++) {
      const t = k < n - 1 ? v.sprayFoamPass : tf - (n - 1) * v.sprayFoamPass, vol = foamV * (t / tf);
      steps.push({ id: 'foam' + (k + 1), kind: 'foam', n: k + 1, area: foamArea, thickness: t, volume: vol, order: vol * (1 + fw), weight: v.sprayFoamDensity > 0 ? vol * v.sprayFoamDensity : null });
    }
  }
  // ---- the mat
  steps.push({ id: 'mat', kind: 'mat', n: 0, area: 0, thickness: 0, volume: 0, order: 0, weight: rb && rb.applicable ? rb.totals.mass : null, note: rb && rb.applicable ? 'steel' : 'nosteel' });
  // ---- concrete: first layer, build-up layers to the crown thickness, then the thickening
  const layers = [], full = shell + thicken;
  let c = 0;
  const first = Math.min(v.sprayFirst, shell);
  layers.push({ t: first, c0: 0, c1: first }); c = first;
  while (c < shell - 1e-9) { const t = Math.min(v.sprayPass, shell - c); layers.push({ t, c0: c, c1: c + t }); c += t; }
  while (c < full - 1e-9) { const t = Math.min(v.sprayPass, full - c); layers.push({ t, c0: c, c1: c + t }); c += t; }
  const parts = layers.map((l) => ({ ...l, area: coveredArea(l.c0) / 1e6 }));
  const weightOf = parts.reduce((s, l) => s + l.area * l.t, 0);
  for (const [i, l] of parts.entries()) {
    const vol = weightOf > 0 ? shellV * ((l.area * l.t) / weightOf) : 0;
    steps.push({ id: 'concrete' + (i + 1), kind: 'concrete', n: i + 1, area: l.area, thickness: l.t, volume: vol, order: vol * (1 + cw), weight: vol * d.density, partial: l.c0 >= shell - 1e-9 && thicken > 0 });
  }
  // ---- time, only from the rates typed
  const timed = v.sprayFoamRate > 0 || v.sprayConcreteRate > 0 || v.sprayWait > 0;
  let run = 0, runV = 0, hours = 0;
  const lastOf = { foam: steps.filter((s) => s.kind === 'foam').length, concrete: steps.filter((s) => s.kind === 'concrete').length };
  for (const s of steps) {
    if (s.weight !== null && s.weight !== undefined) run += s.weight;
    runV += s.volume; s.runWeight = run; s.runVolume = runV; s.hours = null; s.wait = 0;
    if (!timed || s.kind === 'form' || s.kind === 'mat') continue;
    const work = s.kind === 'foam' ? (v.sprayFoamRate > 0 ? s.area / v.sprayFoamRate : 0) : v.sprayConcreteRate > 0 ? s.order / v.sprayConcreteRate : 0;
    s.wait = v.sprayWait > 0 && s.n < lastOf[s.kind] ? v.sprayWait : 0;
    s.hours = work; hours += work + s.wait;
  }
  const sum = (kind, key) => steps.filter((s) => s.kind === kind).reduce((t, s) => t + (s[key] || 0), 0);
  const totals = {
    foam: sum('foam', 'volume'), orderFoam: sum('foam', 'order'), concrete: sum('concrete', 'volume'), order: sum('concrete', 'order'),
    weight: steps.reduce((t, s) => t + (s.weight || 0), 0), hours: timed ? hours : null, wastePct: cw * 100, foamWastePct: fw * 100,
  };
  if (!(v.sprayFoamDensity > 0) && d.foam > 0) remarks.push({ code: 'foamweight', vars: {} });
  if (timed && !(v.sprayFoamRate > 0) && d.foam > 0) remarks.push({ code: 'norate.foam', vars: {} });
  if (timed && !(v.sprayConcreteRate > 0)) remarks.push({ code: 'norate.concrete', vars: {} });
  return { steps, totals, approx, input: inp, remarks, timed };
}

/** The sequence as CSV text (report.js style). shown(v, unit, system) → { value, unit }. */
export function sprayCsv(sp, t = (k) => k, system = 'metric', shown = (v, u) => ({ value: v, unit: u })) {
  const cell = (x) => { let s = String(x ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const line = (...c) => c.map(cell).join(',');
  const n = (x, dp = 2) => (Number.isFinite(x) ? String(Number(x.toFixed(dp))) : '');
  const V = (x, u, dp = 2) => { const y = shown(x, u, system); return n(y.value, dp) + ' ' + y.unit; };
  const out = [line(t('dome.notice')), line(t('dome.spray.title')), line(t('dome.spray.note'))];
  out.push(line(t('dome.spray.col.step'), t('dome.spray.col.area'), t('dome.spray.col.thickness'), t('dome.spray.col.volume'), t('dome.spray.col.order'), t('dome.spray.col.weight'), t('dome.spray.col.running'), ...(sp.timed ? [t('dome.spray.col.hours')] : [])));
  for (const s of sp.steps) {
    out.push(line(t('dome.spray.step.' + s.kind) + (s.n ? ' ' + s.n : '') + (s.note ? ' (' + t('dome.spray.note.' + s.note) + ')' : ''), s.area ? V(s.area, 'm2') : '', s.thickness ? V(s.thickness, 'mm', system === 'imperial' ? 3 : 0) : '',
      s.volume ? V(s.volume, 'm3', 3) : '', s.order ? V(s.order, 'm3', 3) : '', s.weight ? V(s.weight, 'kg', 0) : '', s.runWeight ? V(s.runWeight, 'kg', 0) : '', ...(sp.timed ? [s.hours === null ? '' : n(s.hours + s.wait, 1) + ' h'] : [])));
  }
  out.push(line(t('dome.spray.total'), '', '', V(sp.totals.foam + sp.totals.concrete, 'm3', 3), V(sp.totals.orderFoam + sp.totals.order, 'm3', 3), V(sp.totals.weight, 'kg', 0), '', ...(sp.timed ? [n(sp.totals.hours, 1) + ' h'] : [])));
  for (const r of sp.remarks) out.push(line(t('dome.sev.warning'), t('dome.spray.remark.' + r.code, r.vars || {})));
  return out.join('\n') + '\n';
}

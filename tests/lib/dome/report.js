/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — a dome's figures as a CSV file (0.11 DOME.1). Host-free. Every figure a spec governs says where it came from (your own figure, the
 * spec, or a starting figure that is not from any standard) and, when from a spec, the standard, the clause and how we read it.
 * t(key, vars) = the host's translator (lang keys dome.*); with none, the keys print.
 */
import { openingBendingLines } from './opening-bending.js';
import { citation, unfactoredWhy } from './spec.js';
import { shown, toShown, fieldUnit } from './units.js';
import { barScheduleCsv } from './rebar.js';
import { fixVars } from './pitfalls.js';
import { rampsCsvLines } from './ramps.js';   // 0.12 DOME.11 (ramps)
import { sprayCsv } from './spray.js';
import { bucklingReportLines, crackedReportLines } from './fe3nonpanel.js';   // 0.12.1 (fe3-nonlinear): buckling and cracking figures, when they have been run
import { shellReportLines } from './fe3panel.js';   // 0.12 DOME.11 (fe3): the shell analysis' tables, when it has been run

const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const line = (...c) => c.map(cell).join(',');
const n = (v, dp = 2) => (Number.isFinite(v) ? String(Number(v.toFixed(dp))) : '');

export function reportCsv(result, t = (k) => k, system = result.design.units) {
  const d = result.design, q = result.quantities, f = result.forces, B = result.bending, out = [];
  const V = (v, unit, dp = 2) => { const x = shown(v, unit, system); return [n(x.value, dp), x.unit]; };
  const fieldRow = (k, v) => line(t('dome.f.' + k), n(toShown(k, v, system), 4), fieldUnit(k, system, t('dome.unit.' + k)));
  const facts = (c) => Object.entries(c.label).filter(([, v]) => v).map(([k, v]) => n(v) + ' x ' + t('dome.w.' + (k === 'deadMin' ? 'deadmin' : k))).join(' + ');
  out.push(line(t('dome.report.title'), d.name));
  out.push(line(t('dome.notice')));
  out.push(line(t('dome.report.spec'), result.spec ? result.spec.name : t('dome.spec.none')));
  out.push('');
  out.push(line(t('dome.f.shape'), t('dome.opt.shape.' + d.shape)));
  if (d.plan && d.plan !== 'round') out.push(line(t('dome.f.plan'), t('dome.opt.plan.' + d.plan)));
  for (const k of ['diameter', ...(d.plan === 'oval' ? ['width'] : []), ...(d.plan === 'long' ? ['straight'] : []), ...(d.shape === 'torus' ? ['torusWidth'] : []), 'height', 'stem', 'thicken', 'foam', 'membrane', 'footingWidth', 'footingDepth', 'slab', 'frameWidth', 'frameExtra', 'barDia', 'barSpacing']) out.push(fieldRow(k, d[k]));
  out.push(line(t('dome.f.baseFix'), t('dome.opt.baseFix.' + d.baseFix)));
  (d.joined || []).forEach((j, i) => out.push(line(t('dome.join.n') + ' ' + (i + 1), t('dome.opt.shape.' + j.shape), ...['dx', 'dy', 'diameter', 'height'].map((k) => n(toShown(k === 'dx' || k === 'dy' ? 'atX' : k, j[k], system), 3)), fieldUnit('diameter', system, 'mm'), j.stem === null || j.stem === undefined ? '' : t('dome.f.stem') + ' ' + n(toShown('stem', j.stem, system), 3))));
  if (d.joined && d.joined.length) { const sm = result.built.metrics.free; out.push(line(t('dome.join.note'))); for (const x of (sm && sm.seams) || []) out.push(line(t('dome.join.seam'), x.a + ' / ' + x.b, ...V(x.crest / 1000, 'm'), ...V(x.clear / 1000, 'm'))); }
  if (d.floors.length) out.push(line(t('dome.f.floorSupport'), t('dome.opt.floorSupport.' + d.floorSupport)));
  for (const k of ['density', 'finishLoad', 'snow', 'wind', 'seismic', 'modulus', 'poisson', 'knockdown', 'steelStress']) out.push(fieldRow(k, d[k]));
  out.push('');
  out.push(line(t('dome.report.figure'), t('dome.report.value'), t('dome.report.unit'), t('dome.report.from'), t('dome.report.source'), t('dome.report.read')));
  for (const [k, b] of Object.entries(result.basis)) {
    const src = b.from === 'spec' && b.source ? citation(result.spec, b.source) : '';
    out.push(line(t('dome.f.' + k), n(toShown(k, b.value, system), 4), fieldUnit(k, system, t('dome.unit.' + k)), t('dome.from.' + b.from), src, b.from === 'spec' && b.source ? t('dome.read.' + b.source.read) : ''));
  }
  out.push('');
  out.push(line(t('dome.report.openings')));
  for (const o of result.built.layout.kept) out.push(line(t('dome.opt.kind.' + o.kind) + ' ' + o.n, n(toShown('width', o.width, system)) + ' x ' + n(toShown('height', o.height, system)), fieldUnit('width', system, 'mm'), t('dome.o.az') + ' ' + n(o.az) + '°', t('dome.o.sill') + ' ' + n(toShown('sill', o.sill, system))));
  out.push('');
  out.push(line(t('dome.report.quantities')));
  for (const r of q.rows) out.push(line(t('dome.q.' + r.id), ...V(r.value, r.unit), r.note ? t('dome.q.' + r.note) : ''));
  if (q.bars) out.push(line(t('dome.bars.ratio', { crown: n(q.bars.ratioCrown, 5), base: n(q.bars.ratioBase, 5), want: n(d.rebarRatio, 5) })));
  // 0.12 DOME.7 (bars-spray): the bar schedule and the spraying sequence, with the same notice
  if (result.rebar && result.rebar.applicable) { out.push(''); out.push(...barScheduleCsv(result.rebar, t, system, shown).trimEnd().split('\n').slice(1)); }
  else if (result.rebar && result.rebar.why === 'shape') { out.push(''); out.push(line(t('dome.bars.title'), t('dome.bars.counted'))); }
  if (result.spray) { out.push(''); out.push(...sprayCsv(result.spray, t, system, shown).trimEnd().split('\n').slice(1)); }
  const fr = result.built.metrics.floors || [];
  if (fr.length) {
    out.push('');
    out.push(line(t('dome.report.floors')));
    out.push(line(t('dome.floors.' + d.floorSupport)));
    out.push(line(t('dome.fl.n'), t('dome.fl.level'), t('dome.fl.thickness'), t('dome.fl.load'), t('dome.fl.area'), t('dome.fl.headroom'), t('dome.fl.clear'), t('dome.fl.volume'), t('dome.fl.weight'), t('dome.fl.remarks')));
    for (const f of fr) {
      const m2 = (v) => V(v / 1e6, 'm2').join(' '), m = (v) => V(v / 1000, 'm').join(' ');
      out.push(line(f.n, m(f.level), V(f.thickness, 'mm').join(' '), V(f.load, 'kPa', 2).join(' '), f.used ? m2(f.area) : '', f.used ? m2(f.headroomArea) : '', f.used ? m(f.clear) + ' ' + t('dome.fl.clearto.' + f.clearTo) : '', f.used ? V(f.volume / 1e9, 'm3', 3).join(' ') : '', f.used ? V(f.weight, 'kN', 1).join(' ') : '', f.remarks.map((c) => t('dome.fl.remark.' + c)).join('; ')));
    }
  }
  if (result.ramps) { out.push(''); out.push(...rampsCsvLines(result, t, V, n, line)); }   // 0.12 DOME.11 (ramps)
  if (d.shape === 'torus' && d.torusOpen > 0) { out.push(''); out.push(line(t('dome.part.note'))); out.push(line(t('dome.part.notcovered'))); if ((result.built.layout.torus?.part?.porches || []).length) out.push(line(t('dome.porch.notcovered'))); }   // 0.12.1: a partial ring has no closed solution
  else if (d.shape === 'torus') { out.push(''); out.push(line(t('dome.torus.note'))); out.push(line(t('dome.torus.notcovered'))); }
  // 0.12 DOME.7 (free-shapes): an oval, a long plan or joined domes have no closed analysis here; the principal sections are analysed as ROUND domes and said so
  const uF = shown(1, 'kN/m', system).unit, uS = shown(1, 'MPa', system).unit, uL = shown(1, 'm', system).unit, uM = shown(1, 'kN·m/m', system).unit;
  const parts = result.principal ? result.principal.map((x) => ({ f: x.forces, B: x.bending, sec: x })) : [{ f, B, sec: null }];
  if (result.principal) {
    out.push('');
    out.push(line(t('dome.free.title')));
    out.push(line(t('dome.free.notice')));
    out.push(line(t('dome.free.notcovered.' + (d.joined.length ? 'joined' : d.plan))));
  }
  for (const part of parts) {
  const f = part.f, B = part.B;
  out.push('');
  if (part.sec) out.push(line(t('dome.free.section'), t('dome.free.id.' + part.sec.id.replace(/\d+$/, '')) + (/\d+$/.test(part.sec.id) ? ' ' + part.sec.id.replace(/^\D+/, '') : ''), ...V(part.sec.span / 1000, 'm'), ...V(part.sec.rise / 1000, 'm')));
  out.push(line(t('dome.report.forces')));
  out.push(line(t('dome.forces.notice')));
  out.push(line(t('dome.forces.legend')));
  out.push(line(t(f.unfactored ? unfactoredWhy(result.spec).key : 'dome.forces.factored', { dead: n(f.factors.dead), alone: n(f.factors.deadAlone), min: n(f.factors.deadMin), snow: n(f.factors.snow), wind: n(f.factors.wind), seismic: n(f.factors.seismic), live: n(f.factors.live), spec: result.spec ? result.spec.name : '', what: unfactoredWhy(result.spec).words.map((w) => t(w)).join(', ') })));
  for (const id of ['dead', 'snow']) {
    const c = f.cases[id]; if (!c) continue;
    out.push(line(t('dome.case.' + id), facts(c)));
    out.push(line(t('dome.fc.angle'), t('dome.fc.thickness', { u: shown(1, 'mm', system).unit }), t('dome.fc.nphi', { u: uF }), t('dome.fc.ntheta', { u: uF }), t('dome.fc.sphi', { u: uS }), t('dome.fc.stheta', { u: uS })));
    for (const s of c.stations) out.push(line(n(s.phiDeg, 1), V(s.t, 'mm')[0], V(s.nPhi, 'kN/m', 3)[0], V(s.nTheta, 'kN/m', 3)[0], V(s.sPhi, 'MPa', 3)[0], V(s.sTheta, 'MPa', 3)[0]));
    out.push(line(t('dome.fc.load'), ...V(c.domeLoad, 'kN', 1)));
    out.push(line(t('dome.fc.maxc'), ...V(c.maxCompression.stress, 'MPa', 3)));
    out.push(line(t('dome.fc.hoop'), ...V(c.maxHoopTension ? c.maxHoopTension.n : 0, 'kN/m'), c.hoopZeroDeg !== null ? t('dome.fc.hoopfrom', { deg: n(c.hoopZeroDeg, 1) }) : ''));
    out.push(line(t('dome.fc.thrust'), ...V(c.base.thrust, 'kN/m')));
    out.push(line(t('dome.fc.ring'), ...V(c.base.ringTension, 'kN', 1)));
    out.push(line(t('dome.fc.vertical'), ...V(c.floor.vertical, 'kN/m')));
    if (c.inner) { out.push(line(t('dome.torus.inner.vertical'), ...V(c.floor.innerVertical, 'kN/m'))); out.push(line(t('dome.torus.inner.thrust'), ...V(c.inner.thrust, 'kN/m'))); out.push(line(t('dome.torus.inner.ring'), ...V(c.inner.ringTension, 'kN', 1))); }
    out.push(line(t('dome.fc.bearing'), ...V(c.bearing, 'kPa', 1)));
    const st = V(d.steelStress, 'MPa', 0).join(' ');
    if (c.ringSteel !== null) out.push(line(t('dome.fc.ringsteel'), ...V(c.ringSteel, 'mm2', 2), t('dome.fc.atstress', { stress: st })));
    if (c.hoopSteel !== null) out.push(line(t('dome.fc.hoopsteel'), ...V(c.hoopSteel, 'mm2/m', 3), t('dome.fc.atstress', { stress: st })));
  }
  for (const id of ['wind', 'seismic']) {
    const c = f.cases[id]; if (!c) continue;
    out.push(line(t('dome.case.' + id), facts(c)));
    out.push(line(t('dome.lat.' + id)));
    out.push(line(t('dome.lat.z', { u: uL }), t('dome.lat.n', { u: uF }), t('dome.lat.s', { u: uF }), t('dome.lat.nt', { u: uF })));
    for (const s of c.stations) out.push(line(V(s.z / 1000, 'm')[0], V(s.n, 'kN/m', 3)[0], V(s.s, 'kN/m', 3)[0], V(s.nTheta, 'kN/m', 3)[0]));
    out.push(line(t('dome.lat.shear'), ...V(c.baseShear, 'kN', 1)));
    out.push(line(t('dome.lat.turn'), ...V(c.overturning, 'kN·m', 1)));
    out.push(line(t('dome.lat.floor'), ...V(c.floor.n, 'kN/m')));
    out.push(line(t('dome.lat.floormax'), ...V(c.floor.withDead.max, 'kN/m'), t(c.floor.withDead.max > 0 ? 'dome.lat.uplift' : 'dome.lat.nouplift')));
    out.push(line(t('dome.lat.floormin'), ...V(c.floor.withDead.min, 'kN/m')));
    out.push(line(t('dome.lat.along'), V(c.maxAlong.tension, 'kN/m')[0] + ' / ' + V(c.maxAlong.compression, 'kN/m')[0], uF));
    out.push(line(t('dome.lat.round'), V(c.maxRound.tension, 'kN/m')[0] + ' / ' + V(c.maxRound.compression, 'kN/m')[0], uF));
    out.push(line(t('dome.lat.maxshear'), ...V(c.maxShear, 'kN/m')));
    if (c.upliftSteel !== null) out.push(line(t('dome.lat.upsteel'), ...V(c.upliftSteel, 'mm2/m', 3)));
  }
  out.push('');
  out.push(line(t('dome.report.bending')));
  out.push(line(t('dome.b.notice', { base: t('dome.opt.baseFix.' + B.base) })));
  const where = (x) => t('dome.b.at', { z: V(x.z / 1000, 'm').join(' '), dir: t('dome.b.dir.' + x.dir), face: x.face ? t('dome.b.face.' + x.face) : '' });
  for (const [id, c] of Object.entries(B.cases)) {
    out.push(line(t('dome.case.' + id), facts(f.cases[id])));
    out.push(line(t('dome.lat.z', { u: uL }), t('dome.fc.nphi', { u: uF }), t('dome.fc.ntheta', { u: uF }), t('dome.b.malong', { u: uM }), t('dome.b.mround', { u: uM })));
    for (const s of c.stations) out.push(line(V(s.z / 1000, 'm')[0], V(s.nAlong, 'kN/m', 3)[0], V(s.nRound, 'kN/m', 3)[0], V(s.mAlong, 'kN·m/m', 4)[0], V(s.mRound, 'kN·m/m', 4)[0]));
    out.push(line(t('dome.b.basem'), ...V(c.baseMoment, 'kN·m/m', 4)));
    out.push(line(t('dome.b.maxm'), ...V(c.maxMoment.m, 'kN·m/m', 4), where(c.maxMoment)));
    out.push(line(t('dome.b.push'), ...V(c.basePush, 'kN/m')));
    out.push(line(t('dome.b.ring'), ...V(c.ringTension, 'kN', 1)));
    out.push(c.maxTension ? line(t('dome.b.maxt'), ...V(c.maxTension.stress, 'MPa', 3), where(c.maxTension)) : line(t('dome.b.maxt'), t('dome.b.notension')));
    out.push(line(t('dome.b.maxc'), ...V(c.maxCompression.stress, 'MPa', 3), where(c.maxCompression)));
    if (c.thermal) out.push(line(t('dome.thermal.note', { e: n(c.strain * 1e6, 1), k: n(c.curvature * 1e6, 2), alpha: c.alphaFrom === null ? t('dome.thermal.noalpha') : n(c.alpha * 1e6, 2) + ' ' + t('dome.thermal.perk') + (c.alphaFrom === 'start' ? ' (' + t('dome.thermal.start') + ')' : '') })));
    out.push(line(t('dome.b.crown'), ...V(c.crownDrop, 'mm', 3)));
    out.push(line(t('dome.b.spread'), ...V(c.baseSpread, 'mm', 3)));
    if (c.inner) { out.push(line(t('dome.torus.inner.basem'), ...V(c.inner.baseMoment, 'kN·m/m', 4))); out.push(line(t('dome.torus.inner.push'), ...V(c.inner.basePush, 'kN/m'))); out.push(line(t('dome.torus.inner.ring'), ...V(c.inner.ringTension, 'kN', 1))); }
  }
  }
  out.push('');
  // 0.12 DOME.7 (forces): wind, earthquake and uneven snow bending; creep and cracked stiffness
  if (result.harmonic) {
    const H = result.harmonic, uN = shown(1, 'kN/m', system).unit;
    out.push(line(t('dome.report.harmonic')));
    out.push(line(t('dome.h.notice', { base: t('dome.opt.baseFix.' + H.base) })));
    out.push(line(t('dome.h.legend')));
    for (const [id, c] of Object.entries(H.cases)) {
      out.push(line(t('dome.case.' + id), facts(c)));
      if (id === 'snowUneven') out.push(line(t('dome.h.snownote')));
      out.push(line(t('dome.lat.z', { u: uL }), t('dome.h.nalong', { u: uN }), t('dome.h.nround', { u: uN }), t('dome.h.nshear', { u: uN }), t('dome.b.malong', { u: uM }), t('dome.b.mround', { u: uM })));
      for (const s of c.stations) out.push(line(V(s.z / 1000, 'm')[0], V(s.nAlong, 'kN/m', 3)[0], V(s.nRound, 'kN/m', 3)[0], V(s.nShear, 'kN/m', 3)[0], V(s.mAlong, 'kN·m/m', 4)[0], V(s.mRound, 'kN·m/m', 4)[0]));
      const at = (x) => t('dome.h.at', { z: V(x.z / 1000, 'm').join(' '), dir: t('dome.b.dir.' + x.dir), face: t('dome.b.face.' + x.face), side: t('dome.h.side.' + x.theta) });
      out.push(line(t('dome.h.basem'), ...V(c.baseMoment, 'kN·m/m', 4)));
      out.push(line(t('dome.h.maxm'), ...V(c.maxMoment.m, 'kN·m/m', 4), t('dome.b.at', { z: V(c.maxMoment.z / 1000, 'm').join(' '), dir: t('dome.b.dir.' + c.maxMoment.dir), face: '' })));
      out.push(line(t('dome.h.shear'), ...V(c.baseShear, 'kN', 1)));
      out.push(line(t('dome.h.turn'), ...V(c.overturning, 'kN·m', 1)));
      out.push(line(t('dome.h.vert'), ...V(c.baseVertical, 'kN/m')));
      out.push(line(t('dome.h.sway'), ...V(Math.abs(c.sway), 'mm', 3)));
      out.push(c.maxTension ? line(t('dome.h.maxt'), ...V(c.maxTension.stress, 'MPa', 3), at(c.maxTension)) : line(t('dome.h.maxt'), t('dome.b.notension')));
      out.push(line(t('dome.h.maxc'), ...V(c.maxCompression.stress, 'MPa', 3), at(c.maxCompression)));
    }
    out.push(line(t('dome.h.time', { n: H.pieces, ms: n(H.ms, 0) })));
    out.push('');
  }
  const LT = result.longterm || {};
  if (LT.creep && !LT.creep.failed) {
    const cr = LT.creep;
    out.push(line(t('dome.report.longterm')));
    out.push(line(t('dome.lt.notice')));
    out.push(line(t('dome.lt.creep.title', { e: V(cr.E, 'MPa', 0).join(' '), eeff: V(cr.Eeff, 'MPa', 0).join(' ') })));
    out.push(line(t('dome.lt.col.row'), t('dome.lt.col.short'), t('dome.lt.col.long'), t('dome.lt.col.ratio')));
    for (const [k, u, dp] of [['crownDrop', 'mm', 3], ['baseSpread', 'mm', 3], ['baseMoment', 'kN·m/m', 4], ['maxMoment', 'kN·m/m', 4], ['basePush', 'kN/m', 3], ['ringTension', 'kN', 2]]) out.push(line(t('dome.lt.row.' + k, { u: shown(1, u, system).unit }), V(cr.dead.short[k], u, dp)[0], V(cr.dead.long[k], u, dp)[0], cr.dead.ratio[k] === null ? '' : n(cr.dead.ratio[k], 3)));
    out.push(line(t('dome.lt.creep.same', { factor: n(1 + cr.creep, 2) })));
    out.push('');
  }
  if (LT.cracking) {
    const ck = LT.cracking;
    if (!(LT.creep && !LT.creep.failed)) { out.push(line(t('dome.report.longterm'))); out.push(line(t('dome.lt.notice'))); }
    out.push(line(t('dome.lt.crack.title', { ft: V(ck.tensile, 'MPa', 2).join(' '), es: V(ck.Es, 'MPa', 0).join(' ') })));
    out.push(line(ck.bars ? t('dome.lt.crack.bars', { dia: V(ck.bars.dia, 'mm', 1).join(' '), spacing: V(ck.bars.spacing, 'mm', 0).join(' '), area: V(ck.bars.area * 1000, 'mm2/m', 3).join(' ') }) : t('dome.lt.crack.nobars')));
    out.push(line(t('dome.lt.crack.how')));
    out.push(line(t('dome.lt.col.case'), t('dome.lt.col.cracked'), t('dome.lt.col.where'), t('dome.lt.col.drop', { u: shown(1, 'mm', system).unit }), t('dome.lt.col.moment', { u: uM }), t('dome.lt.col.settled')));
    for (const [id, c] of Object.entries(ck.cases)) {
      if (c.failed) { out.push(line(t('dome.case.' + id), t('dome.lt.failed'))); continue; }
      out.push(line(t('dome.case.' + id), c.count ? c.count + ' / ' + c.of : t('dome.lt.none'), c.bands.map((b) => t('dome.lt.band', { from: V(b.from / 1000, 'm')[0], to: V(b.to / 1000, 'm')[0], dir: t('dome.lt.dir.' + b.dir) })).join('; '),
        V(c.before.crownDrop, 'mm', 3)[0] + (c.noBars ? '' : ' / ' + V(c.after.crownDrop, 'mm', 3)[0]), V(c.before.baseMoment, 'kN·m/m', 4)[0] + (c.noBars ? '' : ' / ' + V(c.after.baseMoment, 'kN·m/m', 4)[0]),
        c.noBars ? '' : c.settled ? t('dome.lt.settled.yes', { n: c.iterations }) : t('dome.lt.settled.no', { n: c.iterations, gap: n((c.residual || 0) * 100, 0) + ' %' })));
    }
    out.push('');
  }
  out.push(line(t('dome.report.buckling')));
  out.push(line(t('dome.bk.notice')));
  if (f.buckling) {
    out.push(line(t('dome.bk.classical'), ...V(f.buckling.classical, 'kPa', 1)));
    out.push(line(t('dome.bk.pressure'), ...V(f.buckling.pressure, 'kPa', 3), t('dome.bk.where', { deg: n(f.buckling.phiDeg, 1) })));
    out.push(line(t('dome.bk.ratio'), n(f.buckling.ratio, 1)));
    out.push(line(t('dome.bk.reduced'), f.buckling.reduced === null ? t('dome.bk.noreduce') : n(f.buckling.reduced, 2), f.buckling.reduced === null ? '' : t('dome.bk.with', { k: n(d.knockdown, 3) })));
  }
  if (d.shape === 'torus' && !(f.torus && f.torus.partial)) {
    const bk = f.torus && f.torus.buckling;
    if (bk) {
      out.push(line(t('dome.torus.bk', { r1: V(bk.r1 / 1000, 'm', 2).join(' '), r2: V(bk.r2 / 1000, 'm', 2).join(' '), limit: n(bk.limit, 0) })));
      out.push(line(t('dome.bk.classical'), ...V(bk.classical, 'kPa', 1)));
      out.push(line(t('dome.bk.pressure'), ...V(bk.pressure, 'kPa', 3), t('dome.bk.where', { deg: n(bk.phiDeg, 1) })));
      out.push(line(t('dome.bk.ratio'), n(bk.ratio, 1)));
      out.push(line(t('dome.bk.reduced'), bk.reduced === null ? t('dome.bk.noreduce') : n(bk.reduced, 2), bk.reduced === null ? '' : t('dome.bk.with', { k: n(d.knockdown, 3) })));
    } else out.push(line(t('dome.torus.bk.none')));
  }
  if (result.windFit) { const w = result.windFit; out.push(line(w.refused ? t('dome.pat.fit.few') : t(w.ok ? 'dome.pat.fit.ok' : 'dome.pat.fit.bad', { c0: n(w.c0, 3), c1: n(w.c1, 3), miss: n(w.maxMiss * 100, 1), tol: n(w.tol * 100, 0), rms: n(w.rms * 100, 1) }))); }
  if (f.openings.length) {
    out.push('');
    out.push(line(t('dome.report.openforces')));
    out.push(line(t('dome.of.notice')));
    const uK = shown(1, 'kN', system).unit;
    out.push(line(t('dome.o.kind'), t('dome.of.along', { u: uK }), t('dome.of.side', { u: uK }), t('dome.of.round', { u: uK })));
    for (const o of f.openings) out.push(line(t('dome.opt.kind.' + o.kind) + ' ' + o.n, V(o.along, 'kN', 1)[0], V(o.alongEachSide, 'kN', 1)[0], V(o.round, 'kN', 1)[0]));
  }
  out.push(...openingBendingLines(result, t, line, V, system));   // 0.12 (openings): the stress round each hole, the frame force, the lintel
  if (result.shell) out.push(...shellReportLines(result.shell, t, line, V, n, system));   // 0.12 DOME.11 (fe3): only after the person has run it
  if (result.buckling) out.push(...bucklingReportLines(result.buckling, t, line, V, n));   // 0.12.1: only after the person has run them
  if (result.cracking) out.push(...crackedReportLines(result.cracking, t, line, V, n));
  out.push('');
  out.push(line(t('dome.report.checks')));
  if (!result.spec) out.push(line(t('dome.spec.nonecheck')));
  else if (!result.checks.length) out.push(line(t('dome.check.none')));
  for (const r of result.checks) out.push(line(t('dome.sev.' + r.severity), r.key === 'dome.issue.read' ? t('dome.rule.' + r.vars.rule) + ': ' + r.vars.text : t(r.key, { ...r.vars, what: r.vars.what ? t('dome.f.' + r.vars.what) : '' }), r.cite, r.read ? t('dome.read.' + r.read) : ''));
  for (const p of result.problems) out.push(line(t('dome.sev.warning'), t('dome.problem.' + p.code, p.vars || {})));
  // 0.12.1 DOME.13 (pitfalls): the design checks, each with its figures in the person's units (a line per finding that needs a look, the others listed after)
  if (result.pitfalls) {
    out.push('', line(t('dome.report.pitfalls')));
    for (const f of result.pitfalls.findings) {
      const figs = f.figures.map((x) => { const v = V(x.value, x.unit, 3); return t('dome.pit.fig.' + x.id) + ' ' + v[0] + (v[1] ? ' ' + v[1] : ''); }).join('; ');
      out.push(line(t('dome.pit.level.' + f.level), t(f.title, f.vars), figs, f.fix ? t(f.fix.label, fixVars(f.fix.vars, system)) : ''));
    }
    out.push(line(t('dome.pit.notcovered')));
  }
  if (result.spec) {
    out.push('');
    out.push(line(t('dome.report.rules'), result.spec.name));
    for (const v of [...Object.values(result.spec.values), ...Object.values(result.spec.more || {})]) out.push(line(t('dome.rule.' + v.rule), v.read === 'none' ? t('dome.read.none') : v.label, v.read === 'none' ? '' : citation(result.spec, v), v.read === 'none' ? '' : t('dome.read.' + v.read)));
  }
  return out.join('\n') + '\n';
}

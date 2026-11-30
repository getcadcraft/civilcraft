/* SPDX-License-Identifier: Apache-2.0 */
/**
 * depth.js — the tool folds of the Grid study add-on's second part (0.12 EC.11.2): switching transients, line surges, traction supply, wind and hybrid
 * plants, controller loops and relay test plans. Each spec's run() reads the typed values, calls an engine of lib/grid and returns a result for
 * depth-ui.js. Units on screen: ohm, mH, uF, ms, km, kW, m/s. Text keys gridstudy.d.<tool>.*
 */
import * as T from './transients.js';
import * as R from './traction.js';
import * as W from './wind.js';
import * as C from './control.js';
import * as Y from './relaytest.js';
import * as P from './plant.js';
import { rowsOf, fx } from './depth-ui.js';

const num = (v, d = 0) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
const bad = (key, vars) => ({ ok: false, error: key, vars });
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2001, i, 1).toLocaleString('en-US', { month: 'short' }));

export const TOOLS = {
  trans: {
    id: 'trans',
    fields: [{ k: 'mode', kind: ['step', 'ac', 'dcshort'], def: 'step' }, { k: 'V', kind: 'num', def: 11000 }, { k: 'freq', kind: 'num', def: 50, show: (v) => v.mode === 'ac' }, { k: 'R', kind: 'num', def: 2 }, { k: 'L', kind: 'num', def: 5 }, { k: 'C', kind: 'num', def: 50 }, { k: 'tEnd', kind: 'num', def: 20 }],
    examples: () => ({ mode: 'step', V: 11000, R: 2, L: 5, C: 50, tEnd: 20 }),
    run(v, ctx) {
      const R_ = num(v.R), L = num(v.L) / 1e3, C_ = num(v.C) / 1e6, V = num(v.V), tEnd = num(v.tEnd) / 1e3;
      const p = { R: R_, L, C: C_, V: v.mode === 'dcshort' ? 0 : V, v0: v.mode === 'dcshort' ? V : 0, tEnd: tEnd > 0 ? tEnd : undefined, freq: v.mode === 'ac' ? num(v.freq, 50) : 0 };
      const r = T.rlc(p); if (!r.ok) return bad('gridstudy.d.trans.bad');
      const lines = [{ key: 'gridstudy.d.trans.res', vars: { vpeak: fx(r.vPeak, 1), ratio: fx(r.ratio, 3), ipeak: fx(r.iPeak, 1), damp: r.damping === 'under' ? fx(r.alpha, 1) : '–', w: fx(r.w0 / (2 * Math.PI), 1) }, id: 'res' }, { key: 'gridstudy.d.trans.damp.' + r.damping, id: 'damp' }];
      return { ok: true, lines, chart: { series: [{ name: ctx.t('gridstudy.d.u.vc'), pts: r.t.map((t, i) => [t * 1e3, r.v[i]]) }], xLabel: 'ms', yLabel: 'V' }, marks: ['gridstudy.d.trans.mark'],
        table: { head: ['gridstudy.col.quantity', 'gridstudy.col.value'], rows: [[ctx.t('gridstudy.d.u.alpha'), fx(r.alpha, 2)], [ctx.t('gridstudy.d.u.f0'), fx(r.w0 / (2 * Math.PI), 2)], [ctx.t('gridstudy.d.u.vpeak'), fx(r.vPeak, 2)], [ctx.t('gridstudy.d.u.ipeak'), fx(r.iPeak, 2)]] } };
    },
  },
  surge: {
    id: 'surge',
    fields: [{ k: 'Z0', kind: 'num', def: 400 }, { k: 'tau', kind: 'num', def: 100 }, { k: 'Zs', kind: 'num', def: 100 }, { k: 'ZL', kind: 'num', def: 1000000000 }, { k: 'V', kind: 'num', def: 1 }],
    examples: () => ({ Z0: 400, tau: 100, Zs: 100, ZL: 1000000000, V: 1 }),
    run(v, ctx) {
      const r = T.lineSurge({ Z0: num(v.Z0), tau: num(v.tau) / 1e6, Zs: num(v.Zs), ZL: num(v.ZL, 1e12), V: num(v.V, 1) });
      if (!r.ok) return bad('gridstudy.d.surge.bad');
      const pts = []; let prev = 0; for (const q of r.rows) { pts.push([q.t * 1e6, prev], [q.t * 1e6, q.far]); prev = q.far; } pts.push([r.rows[r.rows.length - 1].t * 1e6 * 1.05, prev]);
      return { ok: true, lines: [{ key: 'gridstudy.d.surge.res', id: 'res', vars: { first: fx(r.rows[0].far / num(v.V, 1), 3), peak: fx(r.ratio, 3), final: fx(r.final / num(v.V, 1), 3), gs: fx(r.Gs, 3), gl: fx(r.GL, 3) } }],
        chart: { series: [{ name: ctx.t('gridstudy.d.u.far'), pts }], xLabel: 'us', yLabel: ctx.t('gridstudy.d.u.vratio') }, marks: ['gridstudy.d.surge.mark'],
        table: { head: ['gridstudy.col.arrival', 'gridstudy.col.far', 'gridstudy.col.send'], rows: r.rows.slice(0, 12).map((q, i) => [String(i + 1) + ' (' + fx(q.t * 1e6, 1) + ' us)', fx(q.far, 4), fx(q.send, 4)]) } };
    },
  },
  trac: {
    id: 'trac',
    fields: [{ k: 'system', kind: ['dc', 'ac'], def: 'dc' }, { k: 'Voc', kind: 'num', def: 1650, show: (v) => v.system === 'dc' }, { k: 'Rs', kind: 'num', def: 0.03, show: (v) => v.system === 'dc' }, { k: 'rLoop', kind: 'num', def: 0.05, show: (v) => v.system === 'dc' }, { k: 'Umin', kind: 'num', def: 1000, show: (v) => v.system === 'dc' },
      { k: 'subs', kind: 'area', rows: 2, def: '0\n10', show: (v) => v.system === 'dc' }, { k: 'trains', kind: 'area', rows: 3, def: '3, 1500\n6, 2000\n8, -800', show: (v) => v.system === 'dc' },
      { k: 'Us', kind: 'num', def: 27500, show: (v) => v.system === 'ac' }, { k: 'r', kind: 'num', def: 0.2, show: (v) => v.system === 'ac' }, { k: 'x', kind: 'num', def: 0.4, show: (v) => v.system === 'ac' }, { k: 'd', kind: 'num', def: 20, show: (v) => v.system === 'ac' }, { k: 'P', kind: 'num', def: 8000, show: (v) => v.system === 'ac' }, { k: 'pf', kind: 'num', def: 0.9, show: (v) => v.system === 'ac' }],
    run(v) {
      if (v.system === 'ac') {
        const r = R.acFeed({ Us: num(v.Us), r: num(v.r), x: num(v.x), d: num(v.d), P: num(v.P), pf: num(v.pf, 0.9) }); if (!r.ok) return bad('gridstudy.d.trac.bad');
        return { ok: true, lines: [{ key: 'gridstudy.d.trac.ac', id: 'res', vars: { v: fx(r.V, 0), pct: fx(r.dropPct, 2), i: fx(r.I, 1), loss: fx(r.loss, 1) } }], marks: ['gridstudy.d.trac.mark.ac'] };
      }
      const subs = rowsOf(v.subs).filter((r) => r.length >= 1 && Number.isFinite(r[0])).map((r) => ({ x: r[0] })), trains = rowsOf(v.trains).filter((r) => r.length >= 2 && r.every(Number.isFinite)).map((r) => ({ x: r[0], P: r[1] }));
      const r = R.dcTraction({ Voc: num(v.Voc), Rs: num(v.Rs), rLoop: num(v.rLoop), substations: subs, trains, Umin: num(v.Umin) });
      if (!r.ok) return bad(r.bad && r.bad[0] === 'collapse' ? 'gridstudy.d.trac.collapse' : 'gridstudy.d.trac.bad');
      const lines = [{ key: 'gridstudy.d.trac.res', id: 'res', vars: { vmin: fx(r.vMinTrain, 0), psub: fx(r.Psub, 0), loss: fx(r.loss, 0), bal: fx(r.balance, 6) } }];
      if (r.underVoltage.length) lines.push({ key: 'gridstudy.d.trac.under', cls: 'gs-err', id: 'under', vars: { ids: r.underVoltage.join(', '), umin: fx(num(v.Umin), 0) } });
      if (r.regenerationBlocked) lines.push({ key: 'gridstudy.d.trac.regen', cls: 'gs-warn', id: 'regen', vars: { p: fx(r.notAbsorbed, 0) } });
      return { ok: true, lines, marks: ['gridstudy.d.trac.mark'], chart: { series: [{ name: 'V', pts: r.rows.map((q) => [q.x, q.V]) }], xLabel: 'km', yLabel: 'V' },
        table: { head: ['gridstudy.col.id', 'gridstudy.col.km', 'gridstudy.col.volts', 'gridstudy.col.amps', 'gridstudy.col.kw'], rows: r.rows.map((q) => [q.id, fx(q.x, 2), fx(q.V, 0), fx(q.I, 0), fx(q.P, 0)]) } };
    },
  },
  wind: {
    id: 'wind',
    fields: [{ k: 'Pr', kind: 'num', def: 2000 }, { k: 'vin', kind: 'num', def: 3 }, { k: 'vr', kind: 'num', def: 12 }, { k: 'vout', kind: 'num', def: 25 }, { k: 'mean', kind: 'num', def: 7 }, { k: 'k', kind: 'num', def: 2 }, { k: 'href', kind: 'num', def: 50 }, { k: 'hub', kind: 'num', def: 100 }, { k: 'alpha', kind: 'num', def: 0.14 }, { k: 'n', kind: 'num', def: 3 },
      { k: 'avail', kind: 'num', def: 0.97 }, { k: 'losses', kind: 'num', def: 0.08 }, { k: 'pvKw', kind: 'num', def: 2000 }, { k: 'loadYear', kind: 'num', def: 12000000 }, { k: 'shape', kind: ['flat', 'office', 'works'], def: 'works' }, { k: 'batteryKwh', kind: 'num', def: 4000 }, { k: 'batteryKw', kind: 'num', def: 2000 }, { k: 'seed', kind: 'num', def: 1 }],
    examples: () => ({}),
    run(v) {
      const curve = { Pr: num(v.Pr), vin: num(v.vin), vr: num(v.vr), vout: num(v.vout) };
      if (!W.checkCurve(curve)) return bad('gridstudy.d.wind.curve');
      const meanHub = W.shear(num(v.mean), num(v.hub), num(v.href), num(v.alpha, 0.14)), k = num(v.k, 2), n = Math.max(1, Math.round(num(v.n, 1)));
      const e = W.annualEnergy({ curve, mean: meanHub, k, availability: num(v.avail, 1), losses: num(v.losses) });
      if (!e.ok) return bad('gridstudy.d.wind.bad');
      const speeds = W.synthSeries({ mean: meanHub, k, seed: Math.round(num(v.seed, 1)) }), wk = W.windSeries(speeds, curve, n);
      for (let i = 0; i < wk.length; i++) wk[i] *= num(v.avail, 1) * (1 - num(v.losses));
      const pv = new Float64Array(8760); for (let i = 0; i < 8760; i++) { const h = i % 24, doy = Math.floor(i / 24); const day = 0.75 + 0.25 * Math.cos(2 * Math.PI * (doy - 172) / 365); pv[i] = h > 6 && h < 18 ? day * Math.sin(Math.PI * (h - 6) / 12) * 0.9 : 0; }
      const load = P.loadProfile({ yearKwh: num(v.loadYear), shape: v.shape }), h = W.hybridYear({ windKw: wk, pvKw: num(v.pvKw), pvProfile: pv, load, batteryKwh: num(v.batteryKwh), batteryKw: num(v.batteryKw) });
      const lines = [{ key: 'gridstudy.d.wind.res', id: 'res', vars: { mean: fx(meanHub, 2), c: fx(e.c, 2), mwh: fx(e.kWh * n / 1000, 0), cf: fx(e.cf * 100, 1), hours: fx(e.hoursRated, 0), n } },
        { key: 'gridstudy.d.wind.hyb', id: 'hyb', vars: { wind: fx(h.wind / 1000, 0), solar: fx(h.solar / 1000, 0), ss: fx(h.selfSufficiency * 100, 1), exp: fx(h.exported / 1000, 0), imp: fx(h.imported / 1000, 0), cur: fx(h.curtailed / 1000, 0) } }];
      const pts = []; for (let s = 0; s <= curve.vout + 2; s += 0.25) pts.push([s, W.power(curve, s)]);
      return { ok: true, lines, chart: { series: [{ name: 'kW', pts }], xLabel: 'm/s', yLabel: 'kW' }, marks: ['gridstudy.d.wind.mark'],
        table: { head: ['gridstudy.col.month', 'gridstudy.col.gen', 'gridstudy.col.load', 'gridstudy.col.imp', 'gridstudy.col.exp'], rows: h.monthly.map((m, i) => [MONTHS[i], fx(m.pv / 1000, 0), fx(m.load / 1000, 0), fx(m.imported / 1000, 0), fx(m.exported / 1000, 0)]) } };
    },
  },
  ctrl: {
    id: 'ctrl',
    fields: [{ k: 'preset', kind: ['avr', 'governor', 'custom'], def: 'avr' }, { k: 'K', kind: 'num', def: 200, show: (v) => v.preset === 'custom' }, { k: 'integrators', kind: 'num', def: 0, show: (v) => v.preset === 'custom' }, { k: 'lags', kind: 'text', def: '0.05, 0.5, 1, 0.01', show: (v) => v.preset === 'custom' }, { k: 'delay', kind: 'num', def: 0, show: (v) => v.preset === 'custom' },
      { k: 'gain', kind: 'num', def: 1, wide: true }, { k: 'tEnd', kind: 'num', def: 20 }],
    examples: () => ({ preset: 'avr', gain: 1 }),
    run(v, ctx) {
      let loop = v.preset === 'avr' ? C.PRESETS.avr() : v.preset === 'governor' ? C.PRESETS.governor() : { K: num(v.K), integrators: Math.round(num(v.integrators)), lags: String(v.lags).split(/[,;\s]+/).map(Number).filter((x) => x > 0), delay: num(v.delay) };
      loop = { ...loop, K: loop.K * num(v.gain, 1) };
      if (!(loop.K > 0)) return bad('gridstudy.d.ctrl.bad');
      const m = C.margins(loop), b = C.bode(loop, { n: 200 }), s = loop.integrators > 1 ? null : C.step(loop, { tEnd: num(v.tEnd, 20), dt: Math.max(1e-4, num(v.tEnd, 20) / 20000) });
      const lines = [{ key: 'gridstudy.d.ctrl.margins', id: 'margins', vars: { gm: Number.isFinite(m.gmDb) ? fx(m.gmDb, 1) : '–', wpc: m.wpc ? fx(m.wpc, 2) : '–', pm: m.pm === null ? '–' : fx(m.pm, 1), wgc: m.wgc ? fx(m.wgc, 2) : '–' } }, { key: m.stable ? 'gridstudy.d.ctrl.stable' : 'gridstudy.d.ctrl.unstable', cls: m.stable ? 'gs-ok' : 'gs-err', id: 'stable' }];
      if (s && s.ok && !s.diverged) lines.push({ key: 'gridstudy.d.ctrl.step', id: 'step', vars: { os: fx(s.overshoot, 1), ts: s.settling === null ? '–' : fx(s.settling, 2), tr: s.rise === null ? '–' : fx(s.rise, 2), final: fx(s.final, 3) } });
      return { ok: true, lines, marks: ['gridstudy.d.ctrl.mark'], chart: s && s.ok ? { series: [{ name: 'y', pts: s.t.map((t, i) => [t, Math.max(-5, Math.min(5, s.y[i]))]) }], xLabel: 's', yLabel: ctx.t('gridstudy.d.u.step') } : { series: [{ name: 'dB', pts: b.map((q) => [Math.log10(q.w), q.db]) }], xLabel: ctx.t('gridstudy.d.u.logw'), yLabel: 'dB' } };
    },
  },
  relay: {
    id: 'relay',
    fields: [{ k: 'src', kind: ['own', 'study'], def: 'own' }, { k: 'standard', kind: ['iec', 'ieee'], def: 'iec', show: (v) => v.src === 'own' }, { k: 'curve', kind: ['NI', 'VI', 'EI', 'LTI', 'MI'], def: 'NI', show: (v) => v.src === 'own' }, { k: 'pickup', kind: 'num', def: 400, show: (v) => v.src === 'own' }, { k: 'tms', kind: 'num', def: 1, show: (v) => v.src === 'own' },
      { k: 'instPickup', kind: 'num', def: '', show: (v) => v.src === 'own' }, { k: 'ctP', kind: 'num', def: 400 }, { k: 'ctS', kind: 'num', def: 1 }, { k: 'tolPct', kind: 'num', def: 5 }, { k: 'tolMs', kind: 'num', def: 30 },
      { k: 'faultI', kind: 'num', def: 2400 }, { k: 'loadI', kind: 'num', def: 300 }, { k: 'freq', kind: 'num', def: 50 }, { k: 'tauDc', kind: 'num', def: 0.05 }],
    run(v, ctx) {
      const relays = v.src === 'study' && ctx.extra && ctx.extra.devices ? ctx.extra.devices().filter((d) => (d.kind || 'relay') === 'relay') : [{ id: 'R1', standard: v.standard, curve: v.curve, pickup: num(v.pickup), tms: num(v.tms, 1), td: num(v.tms, 1), inst: num(v.instPickup) > 0 ? { pickup: num(v.instPickup), time: 0.02 } : undefined }];
      if (!relays.length) return bad('gridstudy.d.relay.none');
      const p = Y.plan(relays, { ctPrimary: num(v.ctP, 1), ctSecondary: num(v.ctS, 1), tolPct: num(v.tolPct, 5), tolMs: num(v.tolMs, 30) });
      if (!p.rows.length) return bad('gridstudy.d.relay.bad');
      const f = Y.comtrade({ station: 'CadCraft', device: 'Fault record', f: num(v.freq, 50), I: num(v.faultI, 1000), Ipre: num(v.loadI, 100), tauDc: num(v.tauDc) });   // i18n-ignore: device name written into the COMTRADE file
      return { ok: true, lines: [{ key: 'gridstudy.d.relay.res', id: 'res', vars: { n: p.rows.length, r: relays.length, s: f.samples } }], marks: ['gridstudy.d.relay.mark', 'gridstudy.d.relay.mark.comtrade'],
        table: { head: ['gridstudy.col.id', 'gridstudy.col.test', 'gridstudy.col.mult', 'gridstudy.col.secA', 'gridstudy.col.time', 'gridstudy.col.band'], rows: p.rows.slice(0, 60).map((r) => [r.relay, ctx.t('gridstudy.d.u.test.' + r.test), fx(r.multiple, 2), fx(r.secondaryA, 3), r.t === null ? '–' : fx(r.t, 3), r.lo === null ? ctx.t(r.expect === 'operate' ? 'gridstudy.d.u.operate' : 'gridstudy.d.u.nooperate') : ctx.t('gridstudy.d.u.band', { lo: fx(r.lo, 3), hi: fx(r.hi, 3) })]) },
        files: [{ name: 'relay-test-plan.csv', text: Y.planCsv(p), type: 'text/csv', labelKey: 'gridstudy.d.relay.csv' }, { name: 'relay-test-plan.json', text: Y.planJson(p), type: 'application/json', labelKey: 'gridstudy.d.relay.json' },
          { name: 'fault-record.cfg', text: f.cfg, labelKey: 'gridstudy.d.relay.cfg' }, { name: 'fault-record.dat', text: f.dat, labelKey: 'gridstudy.d.relay.dat' }] };
    },
  },
};
export const ORDER = ['trans', 'surge', 'trac', 'wind', 'ctrl', 'relay'];

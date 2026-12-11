/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fe3panel.js: the "Shell analysis" section of the dome panel (0.12 DOME.11, lane fe3). panel.js mounts it with a small Edit; every DOM node comes from the helpers
 * handed in (`el`, `table`), like forcespanel.js; units go through units.js; every string is a text key `dome.fe3.*`.
 *
 *   shellBlocks({ fe, r, t, el, table, U, fx, shown, system }) -> [nodes]       the results of one run: notice, mesh line, per case the statics line, extremes, section tables, openings
 *   shellReportLines(fe, t, line, V, n, system) -> [csv lines]                  the same tables for report.js
 *   mountShellPanel({ t, el, getResult, onRun? }) -> { node, update(r, ctx), result() }   the controls (wind direction, mesh fineness, Run / Cancel, progress), the results and the coloured picture
 *
 * The analysis is linear elastic, uncracked, on a mesh of flat triangles: the notice says so, with the number of elements, and that a licensed engineer must design and
 * check the dome. Nothing runs until the person presses Run.
 */
import { shellAnalysis, ramp, COMBO_PRESETS, cleanWindTable, specWindTable } from './fe3/index.js';
import { mountMorePanel } from './fe3shellpanel.js';   // 0.12.1 DOME.33: imperfect buckling, opening corners, layers, soil, following pressure, tension stiffening
import { mountNonlinearPanel } from './fe3nonpanel.js';   // 0.12.1: buckling, cracking and creep, under the section's own run

const CASE_ORDER = ['dead', 'snow', 'snowUneven', 'wind', 'seismic', 'thermal', 'shrinkage'];
/** The cases of a run in display order: the fixed ones, then the combinations the person switched on (ids 'combo:<name>'). */
const orderOf = (fe) => [...CASE_ORDER.filter((id) => fe.cases.some((c) => c.id === id)), ...fe.cases.filter((c) => c.id.startsWith('combo:')).map((c) => c.id)];
const caseName = (t, id) => (id.startsWith('combo:') ? t('dome.fe3.case.combo', { name: t('dome.fe3.combo.' + id.slice(6)) }) : t('dome.fe3.case.' + id));
const STAGES = { mesh: [0, 0.03], elements: [0.03, 0.12], order: [0.15, 0.02], pattern: [0.17, 0.01], assemble: [0.18, 0.12], factor: [0.3, 0.5], solve: [0.8, 0.17], results: [0.97, 0.03] };

const sci = (v) => (v === 0 ? '0' : Number(v).toExponential(1));

/** Where a figure is: "x 1.2 m, y 0.0 m, 3.4 m up". */
const where = (p, U, t) => t('dome.fe3.at', { x: U(p.x / 1000, 'm', 2), y: U(p.y / 1000, 'm', 2), z: U(p.z / 1000, 'm', 2) });

export function shellBlocks({ fe, r, t, el, table, U, fx, shown, system, stale = false }) {
  const out = [], imp = system === 'imperial', unit = (u) => shown(1, u, system).unit, st = fe.stats, tm = fe.timing;
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-fe3-notice': '' }, t('dome.fe3.notice')));
  out.push(el('p', { className: 'dome-note', 'data-dome-fe3-what': '' }, t('dome.fe3.what', { n: st.elements, nodes: st.nodes, eq: st.equations })));
  if (stale) out.push(el('p', { className: 'dome-note dome-err', 'data-dome-fe3-stale': '' }, t('dome.fe3.stale')));
  out.push(el('p', { className: 'dome-note', 'data-dome-fe3-mesh': '' }, t('dome.fe3.mesh', { h0: U(st.hmin / 1000, 'm', 3), h1: U(st.hmax / 1000, 'm', 3), ang: fx(st.minAngleDeg, 1), thin: st.thinFacets })));
  out.push(el('p', { className: 'dome-note', 'data-dome-fe3-time': '' }, t('dome.fe3.time', { mesh: fx(tm.meshMs, 0), factor: fx(tm.factorMs, 0), solve: fx(tm.solveMs, 0), total: fx(tm.totalMs, 0) })));
  const inp = fe.input || {};
  out.push(el('p', { className: 'dome-note' }, t('dome.fe3.dirs', { wind: fx(inp.windDir || 0, 0), seis: fx(inp.seismicDir || 0, 0) })));
  if (st.ties && st.ties.free) out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.ties.free', { n: st.ties.free })));
  for (const n of fe.notes || []) out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.note.' + n.code.replace(/^fe3\./, ''), n.vars || {})));
  for (const pr of fe.meshProblems || []) if (pr.code === 'fe3.entry' || pr.code === 'fe3.entry.meshed' || pr.code === 'fe3.partring.endopen' || pr.code === 'fe3.partring.endcut') out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-fe3-entry': '' }, t('dome.fe3.' + pr.code.replace(/^fe3\./, ''), pr.vars)));
  if (fe.footing && fe.footing !== 'none') out.push(el('p', { className: 'dome-note', 'data-dome-fe3-footing': '' }, t('dome.fe3.footing.' + fe.footing)));
  const cases = orderOf(fe).map((id) => fe.cases.find((c) => c.id === id));
  for (const c of cases) {
    const S = c.summary, B = c.base, ST = c.statics;
    const pos = (p) => where(p, U, t);
    out.push(el('div', { 'data-dome-fe3-case': c.id },
      el('h5', {}, caseName(t, c.id)),
      c.alone ? el('p', { className: 'dome-note dome-warn' }, t(c.id === 'thermal' ? 'dome.fe3.unfactored.thermal' : 'dome.fe3.unfactored.shrink', { alpha: inp.alpha ? fx(inp.alpha * 1e6, 2) : '', from: inp.alphaFrom === 'start' ? t('dome.fe3.alpha.start') : t('dome.fe3.alpha.yours') })) : null,
      el('p', { className: 'dome-note', 'data-dome-fe3-statics': c.id }, t('dome.fe3.statics', {
        loadV: U(-ST.load.fz, 'kN', 3), reactV: U(ST.react.fz, 'kN', 3), loadH: U(Math.hypot(ST.load.fx, ST.load.fy), 'kN', 3), reactH: U(Math.hypot(ST.react.fx, ST.react.fy), 'kN', 3), force: sci(ST.forceRel), moment: sci(ST.momentRel) })),
      table([
        [t('dome.fe3.maxt'), S.maxTension ? U(S.maxTension.stress, 'MPa', imp ? 0 : 3) + ' · ' + t('dome.b.face.' + S.maxTension.face) + ' · ' + pos(S.maxTension) : t('dome.b.notension')],
        [t('dome.fe3.maxc'), S.maxCompression ? U(S.maxCompression.stress, 'MPa', imp ? 0 : 3) + ' · ' + t('dome.b.face.' + S.maxCompression.face) + ' · ' + pos(S.maxCompression) : '–'],
        [t('dome.fe3.maxnt'), S.maxNTension ? U(S.maxNTension.n, 'kN/m', 3) + ' · ' + pos(S.maxNTension) : t('dome.b.notension')],
        [t('dome.fe3.maxnc'), S.maxNCompression ? U(S.maxNCompression.n, 'kN/m', 3) + ' · ' + pos(S.maxNCompression) : '–'],
        [t('dome.fe3.maxm'), U(S.maxMoment.m, 'kN·m/m', 3) + ' · ' + pos(S.maxMoment)],
        [t('dome.fe3.maxu'), U(S.maxMovement.mm, 'mm', 3) + ' · ' + pos(S.maxMovement)],
        [t('dome.fe3.basem'), U(B.moment, 'kN·m/m', 3)],
        [t('dome.fe3.baseshear'), U(B.shear, 'kN', 2)], [t('dome.fe3.basevert'), U(B.vertical, 'kN', 2)], [t('dome.fe3.baseturn'), U(B.overturning, 'kN·m', 1)],
      ].map((cells) => ({ cells }))),
      ...c.tables.map((tb) => tb.rows.length ? el('div', { 'data-dome-fe3-table': tb.id },
        el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3.sec.' + tb.id))),
        table([{ head: true, cells: [...(tb.id === 'ring' ? [t('dome.fe3.col.r', { u: unit('m') })] : []), t('dome.fe3.col.z', { u: unit('m') }), t('dome.fe3.col.nalong', { u: unit('kN/m') }), t('dome.fe3.col.nround', { u: unit('kN/m') }), t('dome.fe3.col.nshear', { u: unit('kN/m') }), t('dome.fe3.col.malong', { u: unit('kN·m/m') }), t('dome.fe3.col.mround', { u: unit('kN·m/m') })] },
          ...tb.rows.map((x) => ({ cells: [...(tb.id === 'ring' ? [fx(shown(x.r / 1000, 'm', system).value, 2)] : []), fx(shown(x.z / 1000, 'm', system).value, 2), fx(shown(x.Nalong, 'kN/m', system).value, 2), fx(shown(x.Nround, 'kN/m', system).value, 2), fx(shown(x.Nshear, 'kN/m', system).value, 2), fx(shown(x.Malong, 'kN·m/m', system).value, 3), fx(shown(x.Mround, 'kN·m/m', system).value, 3)] }))], 'dome-num'),
        table([{ head: true, cells: [t('dome.fe3.col.z', { u: unit('m') }), t('dome.fe3.col.t', { u: unit('mm') }), t('dome.fe3.col.sten', { u: unit('MPa') }), t('dome.fe3.col.scomp', { u: unit('MPa') }), t('dome.fe3.col.u', { u: unit('mm') })] },
          ...tb.rows.map((x) => ({ cells: [fx(shown(x.z / 1000, 'm', system).value, 2), fx(shown(x.t, 'mm', system).value, imp ? 2 : 0), fx(shown(x.sTen, 'MPa', system).value, imp ? 0 : 3), fx(shown(x.sComp, 'MPa', system).value, imp ? 0 : 3), fx(shown(x.disp, 'mm', system).value, 3)] }))], 'dome-num')) : null),
      ...(c.ringBeam && c.ringBeam.length ? [el('div', { 'data-dome-fe3-ringbeam': c.id }, el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3.ringbeam'))),
        table([{ head: true, cells: [t('dome.fe3.rb.col.r', { u: unit('m') }), t('dome.fe3.rb.col.n', { u: unit('kN') }), t('dome.fe3.rb.col.range', { u: unit('kN') }), t('dome.fe3.rb.col.mplan', { u: unit('kN·m') }), t('dome.fe3.rb.col.mvert', { u: unit('kN·m') }), t('dome.fe3.rb.col.t', { u: unit('kN·m') })] },
          ...c.ringBeam.map((b) => ({ cells: [fx(shown(b.radius / 1000, 'm', system).value, 2), fx(shown(b.tension, 'kN', system).value, 2), fx(shown(b.min, 'kN', system).value, 2) + ' / ' + fx(shown(b.max, 'kN', system).value, 2), fx(shown(b.mPlan, 'kN·m', system).value, 3), fx(shown(b.mVertical, 'kN·m', system).value, 3), fx(shown(b.torsion, 'kN·m', system).value, 3)] }))], 'dome-num'))] : []),
      ...(c.openings.length ? [el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3.openings')))] : []),
      ...c.openings.map((o) => el('div', { 'data-dome-fe3-opening': o.n },
        el('p', { className: 'dome-note' }, t('dome.fe3.open.peak', { n: o.n, kind: t('dome.opt.kind.' + o.kind), ten: U(o.peakTension, 'MPa', imp ? 0 : 3), comp: U(-o.peakCompression, 'MPa', imp ? 0 : 3), far: U(o.far, 'MPa', imp ? 0 : 3), factor: fx(o.factor, 2), r: U(o.radius / 1000, 'm', 2) })),
        o.estimate ? el('p', { className: 'dome-note dome-warn', 'data-dome-fe3-estimate': o.n }, t('dome.fe3.open.estimate', { worst: U(Math.abs(o.estimate.edge.worst), 'MPa', imp ? 0 : 3), factor: fx(o.estimate.edge.factor, 2) })) : null,
        o.corner ? el('div', { 'data-dome-fe3-corner': o.n },
          el('p', { className: 'dome-note' }, t('dome.fe3.corner.title', { n: o.n, k: fx(o.corner.dist, 1), mm: U(o.corner.distMm, 'mm', 0) })),
          table([{ head: true, cells: [t('dome.fe3.corner.col.corner'), t('dome.fe3.col.sten', { u: unit('MPa') }), t('dome.fe3.col.scomp', { u: unit('MPa') }), t('dome.fe3.corner.col.peak', { u: unit('MPa') })] },
            ...o.corner.list.map((k) => ({ cells: [t('dome.fe3.corner.key.' + k.key), fx(shown(k.tension, 'MPa', system).value, imp ? 0 : 3), fx(shown(k.compression, 'MPa', system).value, imp ? 0 : 3), fx(shown(k.peakTension, 'MPa', system).value, imp ? 0 : 3) + ' / ' + fx(shown(k.peakCompression, 'MPa', system).value, imp ? 0 : 3)] }))], 'dome-num'),
          el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.corner.peaknote')),
          o.resultants && o.resultants.length ? table([{ head: true, cells: [t('dome.fe3.side.title'), t('dome.fe3.side.col.len', { u: unit('m') }), t('dome.fe3.side.col.fn', { u: unit('kN') }), t('dome.fe3.side.col.ft', { u: unit('kN') }), t('dome.fe3.side.col.mn', { u: unit('kN·m') })] },
            ...o.resultants.map((r2) => ({ cells: [t('dome.fe3.side.' + r2.side), fx(shown(r2.length / 1000, 'm', system).value, 2), fx(shown(r2.Fn, 'kN', system).value, 2), fx(shown(r2.Ft, 'kN', system).value, 2), fx(shown(r2.Mn, 'kN·m', system).value, 3)] }))], 'dome-num') : null) : null,
        (c.id === 'snow' || (c.id === 'dead' && !cases.some((k) => k.id === 'snow'))) ? table([{ head: true, cells: [t('dome.fe3.col.s'), t('dome.fe3.col.z', { u: unit('m') }), t('dome.fe3.col.nedge', { u: unit('kN/m') }), t('dome.fe3.col.nnorm', { u: unit('kN/m') }), t('dome.fe3.col.medge', { u: unit('kN·m/m') }), t('dome.fe3.col.sin', { u: unit('MPa') }), t('dome.fe3.col.sout', { u: unit('MPa') })] },
          ...o.rows.map((x) => ({ cells: [fx(x.s * 100, 0) + ' %', fx(shown(x.z / 1000, 'm', system).value, 2), fx(shown(x.Nedge, 'kN/m', system).value, 2), fx(shown(x.Nnormal, 'kN/m', system).value, 2), fx(shown(x.Medge, 'kN·m/m', system).value, 3), fx(shown(x.sEdgeIn, 'MPa', system).value, imp ? 0 : 3), fx(shown(x.sEdgeOut, 'MPa', system).value, imp ? 0 : 3)] }))], 'dome-num') : null,
      ))));
  }
  out.push(el('p', { className: 'dome-note', 'data-dome-fe3-limits': '' }, t('dome.fe3.limits')));
  return out;
}

/** The report lines (report.js): the same tables as the panel's. line(...cells), V(value, unit, dp) -> [number, unit], n(value, dp). */
export function shellReportLines(fe, t, line, V, n, system) {
  const out = [], st = fe.stats;
  out.push('');
  out.push(line(t('dome.fe3.title')));
  out.push(line(t('dome.fe3.notice')));
  out.push(line(t('dome.fe3.what', { n: st.elements, nodes: st.nodes, eq: st.equations })));
  out.push(line(t('dome.fe3.limits')));
  // 0.12.1 DOME.33: the layers and the soil the run used, with whose figures they are
  const LY = fe.input && fe.input.layers, mark = (k) => (LY && LY.from && LY.from[k] === 'start' ? t('dome.fe3x.report.start') : t('dome.fe3x.report.yours'));
  if (LY) {
    const parts = [];
    if (LY.foam) parts.push(t('dome.fe3x.report.foam', { e: String(LY.foamE), em: mark('foamE'), rho: String(LY.foamRho), rm: mark('foamRho') }));
    if (LY.membrane) parts.push(t('dome.fe3x.report.membrane', { e: String(LY.membraneE), em: mark('membraneE'), w: String(LY.membraneWeight), wm: mark('membraneWeight') }));
    out.push(line(t('dome.fe3x.report.layers', { list: parts.join('; ') })));
  }
  if (fe.input && fe.input.soilK > 0) out.push(line(t('dome.fe3x.report.soil', { k: String(fe.input.soilK) })));
  // 0.12.1 DOME.33 (second pass): the ground level, the soil's lateral springs and the at-rest earth pressure, with whose figures they are
  const GR = fe.input && fe.input.ground;
  if (GR) { const gm = (k) => (GR.from && GR.from[k] === 'start' ? t('dome.fe3x.report.start') : t('dome.fe3x.report.yours')); out.push(line(t('dome.fe3x.report.ground', { g: V(GR.ground, 'mm', 0).join(' '), kh: String(GR.kh), khm: gm('kh'), k0: String(GR.K0), k0m: gm('K0'), gamma: String(GR.gamma), gm: gm('gamma') }))); }
  for (const id of orderOf(fe)) {
    const c = fe.cases.find((k) => k.id === id); if (!c) continue;
    const S = c.summary, ST = c.statics;
    out.push(line(caseName(t, id)));
    out.push(line(t('dome.fe3.statics', { loadV: V(-ST.load.fz, 'kN', 3).join(' '), reactV: V(ST.react.fz, 'kN', 3).join(' '), loadH: V(Math.hypot(ST.load.fx, ST.load.fy), 'kN', 3).join(' '), reactH: V(Math.hypot(ST.react.fx, ST.react.fy), 'kN', 3).join(' '), force: sci(ST.forceRel), moment: sci(ST.momentRel) })));
    if (S.maxTension) out.push(line(t('dome.fe3.maxt'), ...V(S.maxTension.stress, 'MPa', 3), t('dome.b.face.' + S.maxTension.face), t('dome.fe3.at', { x: V(S.maxTension.x / 1000, 'm', 2)[0], y: V(S.maxTension.y / 1000, 'm', 2)[0], z: V(S.maxTension.z / 1000, 'm', 2)[0] })));
    if (S.maxCompression) out.push(line(t('dome.fe3.maxc'), ...V(S.maxCompression.stress, 'MPa', 3), t('dome.b.face.' + S.maxCompression.face), t('dome.fe3.at', { x: V(S.maxCompression.x / 1000, 'm', 2)[0], y: V(S.maxCompression.y / 1000, 'm', 2)[0], z: V(S.maxCompression.z / 1000, 'm', 2)[0] })));
    out.push(line(t('dome.fe3.maxm'), ...V(S.maxMoment.m, 'kN·m/m', 3)));
    out.push(line(t('dome.fe3.maxu'), ...V(S.maxMovement.mm, 'mm', 3)));
    for (const tb of c.tables) {
      if (!tb.rows.length) continue;
      out.push(line(t('dome.fe3.sec.' + tb.id)));
      out.push(line(t('dome.fe3.col.z', { u: V(1, 'm')[1] }), t('dome.fe3.col.nalong', { u: V(1, 'kN/m')[1] }), t('dome.fe3.col.nround', { u: V(1, 'kN/m')[1] }), t('dome.fe3.col.nshear', { u: V(1, 'kN/m')[1] }), t('dome.fe3.col.malong', { u: V(1, 'kN·m/m')[1] }), t('dome.fe3.col.mround', { u: V(1, 'kN·m/m')[1] }), t('dome.fe3.col.sten', { u: V(1, 'MPa')[1] }), t('dome.fe3.col.scomp', { u: V(1, 'MPa')[1] })));
      for (const x of tb.rows) out.push(line(V(x.z / 1000, 'm', 2)[0], V(x.Nalong, 'kN/m', 2)[0], V(x.Nround, 'kN/m', 2)[0], V(x.Nshear, 'kN/m', 2)[0], V(x.Malong, 'kN·m/m', 3)[0], V(x.Mround, 'kN·m/m', 3)[0], V(x.sTen, 'MPa', 3)[0], V(x.sComp, 'MPa', 3)[0]));
    }
    for (const b of c.ringBeam || []) out.push(line(t('dome.fe3.ringbeam'), ...V(b.radius / 1000, 'm', 2), ...V(b.tension, 'kN', 2), ...V(b.mPlan, 'kN·m', 3), ...V(b.mVertical, 'kN·m', 3), ...V(b.torsion, 'kN·m', 3)));
    for (const o of c.openings) {
      out.push(line(t('dome.fe3.open.peak', { n: o.n, kind: t('dome.opt.kind.' + o.kind), ten: V(o.peakTension, 'MPa', 3).join(' '), comp: V(-o.peakCompression, 'MPa', 3).join(' '), far: V(o.far, 'MPa', 3).join(' '), factor: n(o.factor, 2), r: V(o.radius / 1000, 'm', 2).join(' ') })));
      if (o.corner) { for (const k of o.corner.list) out.push(line(t('dome.fe3.corner.title', { n: o.n, k: n(o.corner.dist, 1), mm: V(o.corner.distMm, 'mm', 0).join(' ') }), t('dome.fe3.corner.key.' + k.key), ...V(k.tension, 'MPa', 3), ...V(k.compression, 'MPa', 3))); for (const r2 of o.resultants || []) out.push(line(t('dome.fe3.side.title'), t('dome.fe3.side.' + r2.side), ...V(r2.length / 1000, 'm', 2), ...V(r2.Fn, 'kN', 2), ...V(r2.Ft, 'kN', 2), ...V(r2.Mn, 'kN·m', 3))); out.push(line(t('dome.fe3.corner.peaknote'))); }
      if (o.estimate) out.push(line(t('dome.fe3.open.estimate', { worst: V(Math.abs(o.estimate.edge.worst), 'MPa', 3).join(' '), factor: n(o.estimate.edge.factor, 2) })));
    }
  }
  return out;
}

/** The controls, the results and the picture. `getResult()` = the panel's current design() result. */
export function mountShellPanel({ t, el, getResult, getSpec = null, onDone = null }) {
  let fe = null, feKey = '', job = null, ctx = null, stale = false, field = 'N2', caseId = 'dead', inside = false, yaw = -0.7, pitch = 0.6;
  const key = (r) => JSON.stringify([r.design, r.forceInput]);
  const numBox = (name, val) => el('input', { type: 'number', value: String(val), step: '15', 'data-dome-fe3': name, className: 'dome-fe3-num field-cc' });
  const wind = numBox('windDir', 0), seis = numBox('seismicDir', 0);
  const detail = el('select', { class: 'field-cc',  'data-dome-fe3': 'detail' }, ...[['coarse', 'dome.fe3.detail.coarse'], ['normal', 'dome.fe3.detail.normal'], ['fine', 'dome.fe3.detail.fine']].map(([v, k]) => el('option', { value: v }, t(k))));
  detail.value = 'normal';
  // 0.12.1: the options (factors on temperature and shrinkage, the combinations, the wind table, the distance for the corner stresses, the ramps' weight, the footing)
  const gT = numBox('gammaTemp', 1), gS = numBox('gammaShrink', 1), corner = numBox('cornerDist', 3);
  gT.step = gS.step = '0.05'; corner.step = '0.5';
  const rampsBox = el('input', { type: 'checkbox', 'data-dome-fe3': 'rampsOnShell' }), footSel = el('select', { class: 'field-cc',  'data-dome-fe3': 'footing' }, ...[['beam', 'dome.fe3.footing.opt.beam'], ['spring', 'dome.fe3.footing.opt.spring']].map(([v, k]) => el('option', { value: v }, t(k))));
  const comboBoxes = COMBO_PRESETS.map((p) => { const b = el('input', { type: 'checkbox', 'data-dome-fe3-combo': p.id }); return { p, b, label: el('label', { className: 'dome-note' }, b, ' ' + t('dome.fe3.combo.' + p.id)) }; });
  const wtBox = el('textarea', { rows: 4, 'data-dome-fe3': 'windTable', className: 'dome-fe3-wt field-cc', placeholder: t('dome.fe3.wt.placeholder'), style: 'width:100%;font-family:monospace' }), wtState = el('p', { className: 'dome-note', 'data-dome-fe3-wtstate': '' });
  const wtSpecBtn = el('button', { type: 'button', className: 'btn-line', hidden: true, 'data-dome-act': 'fe3-wt-spec' }, t('dome.fe3.wt.spec'));
  const wtState_ = () => {
    const txt = wtBox.value.trim(); if (!txt) { wtState.textContent = t('dome.fe3.wt.none'); wtState.className = 'dome-note'; return; }
    const c = cleanWindTable(txt);
    if (c.ok) { wtState.textContent = t('dome.fe3.wt.ok', { n: c.table.angles.length, by: c.table.by, pressure: t('dome.fe3.wt.p.' + c.table.pressure) }); wtState.className = 'dome-note'; } else { wtState.textContent = t('dome.fe3.wt.bad', { why: t('dome.fe3.wt.why.' + c.why) }); wtState.className = 'dome-note dome-err'; }
  };
  wtBox.oninput = wtState_; wtState_();
  wtSpecBtn.onclick = () => { const sp = getSpec ? specWindTable(getSpec()) : null; if (sp) { wtBox.value = JSON.stringify(sp.table); wtState_(); } };
  const prog = el('progress', { max: 1, value: 0, hidden: true, 'data-dome-fe3-progress': '' }), stage = el('span', { className: 'dome-note', 'data-dome-fe3-stage': '' });
  const runBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-run' }, t('dome.fe3.run'));
  const cancelBtn = el('button', { type: 'button', className: 'btn-line', hidden: true, 'data-dome-act': 'fe3-cancel' }, t('dome.fe3.cancel'));
  const body = el('div', { 'data-dome-fe3-out': '' }), picBox = el('div', { 'data-dome-fe3-pic': '' }), status = el('p', { className: 'dome-note', 'data-dome-fe3-status': '' });
  const DETAIL = { coarse: 1.6, normal: 1, fine: 0.5 };
  const porchSays = el('p', { className: 'dome-note dome-warn', 'data-dome-fe3-porch': '' }); porchSays.hidden = true;   // 0.12 DOME.16: the porch's arches and wall are not in the mesh
  const more = mountMorePanel({ t, el, getResult });
  const nonlin = mountNonlinearPanel({ t, el, getResult, onDone });   // 0.12.1: its own two buttons; nothing runs until one is pressed
  const node = el('div', { className: 'dome-fe3' },
    el('p', { className: 'dome-note dome-warn', 'data-dome-fe3-intro': '' }, t('dome.fe3.notice')),
    el('p', { className: 'dome-note' }, t('dome.fe3.help')),
    porchSays,
    el('div', { className: 'dome-grid' },
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.winddir')), wind),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.seisdir')), seis),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.detail')), detail),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.gammatemp')), gT),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.gammashrink')), gS),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.cornerdist')), corner),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.footing.label')), footSel)),
    el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3.combos'))), el('div', { className: 'dome-row', 'data-dome-fe3-combos': '' }, ...comboBoxes.map((c) => c.label)),
    el('label', { className: 'dome-note' }, rampsBox, ' ' + t('dome.fe3.rampsonshell')),
    el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3.wt.title')), ' ', t('dome.fe3.wt.help')), wtBox, wtState, wtSpecBtn,
    el('div', { className: 'dome-row' }, runBtn, cancelBtn, prog, stage), status, body, picBox, nonlin.node, more.node);

  const pct = (p) => { const [a, w] = STAGES[p.stage] || [0, 0]; return Math.min(1, a + w * (p.frac || 0)); };
  const run = async () => {
    const r = getResult(); if (!r || job) return;
    runBtn.disabled = true; cancelBtn.hidden = false; prog.hidden = false; prog.value = 0; status.textContent = ''; status.className = 'dome-note';
    job = shellAnalysis(r, { detail: DETAIL[detail.value] || 1, windDir: Number(wind.value) || 0, seismicDir: Number(seis.value) || 0, gammaTemp: gT.value === '' ? 1 : Number(gT.value), gammaShrink: gS.value === '' ? 1 : Number(gS.value), cornerDist: Number(corner.value) || 3, footing: footSel.value, rampsOnShell: rampsBox.checked ? true : undefined, windTable: wtBox.value.trim() || undefined, combos: comboBoxes.filter((c) => c.b.checked).map((c) => c.p.id), onProgress: (p) => { prog.value = pct(p); stage.textContent = t('dome.fe3.stage.' + p.stage); } });
    const mine = job;
    try {
      const res = await mine;
      fe = res; feKey = key(r); stale = false;
      r.shell = fe;
      status.textContent = t('dome.fe3.done', { ms: Math.round(res.timing.totalMs), how: t('dome.fe3.how.' + (mine.how() || 'direct')) });
      if (!res.cases.some((c) => c.id === caseId)) caseId = 'dead';
      draw();
      if (onDone) { try { onDone(fe); } catch { /* the panel's own redraw never stops a result */ } }
      if (typeof dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') { try { dispatchEvent(new CustomEvent('cc-dome-shell', { detail: { cases: fe.cases.map((c) => c.id) } })); } catch { /* an event is a convenience */ } }
    } catch (err) {
      status.textContent = err && err.cancelled || (err && err.message === 'cancelled') ? t('dome.fe3.cancelled') : t('dome.fe3.failed', { why: String((err && err.message) || err) });
      status.className = 'dome-note dome-err';
    } finally { job = null; runBtn.disabled = false; cancelBtn.hidden = true; prog.hidden = true; stage.textContent = ''; }
  };
  runBtn.onclick = run;
  cancelBtn.onclick = () => { if (job) job.cancel(); };

  // ---- the coloured picture of the mesh
  let canvas = null, sel = null, caseSel = null, legend = null, dragging = null;
  const FIELDS = [['N2', 'dome.fe3.f.n2', 'kN/m', 1], ['N1', 'dome.fe3.f.n1', 'kN/m', 1], ['sComp', 'dome.fe3.f.scomp', 'MPa', 1], ['sTen', 'dome.fe3.f.sten', 'MPa', 1], ['M1', 'dome.fe3.f.m1', 'kN·m/m', 1e-3], ['disp', 'dome.fe3.f.disp', 'mm', 1]];
  function paint() {
    if (!fe || !canvas) return;
    const c = fe.cases.find((x) => x.id === caseId) || fe.cases[0], f = FIELDS.find((x) => x[0] === field) || FIELDS[0], vals = c.fields[f[0]], m = fe.mesh, W = canvas.width, H = canvas.height, g = canvas.getContext('2d');
    g.clearRect(0, 0, W, H);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const V = (x, y, z) => { const a = x * cy - y * sy, b = x * sy + y * cy; return [a, b * sp + z * cp, -b * cp + z * sp]; };
    let lo = Infinity, hi = -Infinity; for (let n = 0; n < m.N; n++) { const v = vals[n]; if (v < lo) lo = v; if (v > hi) hi = v; }
    // clip the colour range to the 2nd and 98th percentile so one corner does not wash the rest out
    const sorted = Float64Array.from(vals).sort(), a = sorted[Math.floor(0.02 * (sorted.length - 1))], b = sorted[Math.floor(0.98 * (sorted.length - 1))];
    const L0 = Math.min(a, 0 > a && 0 < b ? a : a), L1 = b;
    const P = new Float64Array(3 * m.N); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let n = 0; n < m.N; n++) { const q = V(m.X[3 * n], m.X[3 * n + 1], m.X[3 * n + 2]); P[3 * n] = q[0]; P[3 * n + 1] = q[1]; P[3 * n + 2] = q[2]; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const k = (0.94 * Math.min(W, H)) / Math.max(x1 - x0, y1 - y0, 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, tri = [];
    for (let e = 0; e < m.M; e++) {
      const A = m.T[3 * e], B = m.T[3 * e + 1], C = m.T[3 * e + 2];
      const ux = P[3 * B] - P[3 * A], uy = P[3 * B + 1] - P[3 * A + 1], vx = P[3 * C] - P[3 * A], vy = P[3 * C + 1] - P[3 * A + 1], facing = ux * vy - uy * vx > 0;   // counter-clockwise on screen = outward normal toward the viewer
      if (facing === inside) continue;
      tri.push([e, (P[3 * A + 2] + P[3 * B + 2] + P[3 * C + 2]) / 3]);
    }
    tri.sort((p, q) => p[1] - q[1]);
    for (const [e] of tri) {
      const A = m.T[3 * e], B = m.T[3 * e + 1], C = m.T[3 * e + 2], v = (vals[A] + vals[B] + vals[C]) / 3, col = ramp(v, L0, L1);
      g.fillStyle = 'rgb(' + col.join(',') + ')'; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(W / 2 + (P[3 * A] - mx) * k, H / 2 - (P[3 * A + 1] - my) * k); g.lineTo(W / 2 + (P[3 * B] - mx) * k, H / 2 - (P[3 * B + 1] - my) * k); g.lineTo(W / 2 + (P[3 * C] - mx) * k, H / 2 - (P[3 * C + 1] - my) * k); g.closePath(); g.fill(); g.stroke();
    }
    const sys = ctx ? ctx.system : 'metric', sh = ctx ? ctx.shown : (v, u) => ({ value: v, unit: u });
    legend.textContent = t('dome.fe3.legend', { field: t(f[1]), lo: String(Number(sh(L0 * f[3], f[2], sys).value.toPrecision(3))), hi: String(Number(sh(L1 * f[3], f[2], sys).value.toPrecision(3))), unit: sh(1, f[2], sys).unit });
  }
  function draw() {
    if (!fe) { picBox.replaceChildren(); return; }
    if (!canvas) {
      canvas = el('canvas', { width: 420, height: 320, className: 'dome-fe3-canvas', 'data-dome-fe3-canvas': '', style: 'width:100%;max-width:420px;background:#fff;border:1px solid #ccc;touch-action:none' });
      canvas.addEventListener('pointerdown', (ev) => { dragging = [ev.clientX, ev.clientY]; try { canvas.setPointerCapture(ev.pointerId); } catch { /* not every host */ } });
      canvas.addEventListener('pointermove', (ev) => { if (!dragging) return; yaw += (ev.clientX - dragging[0]) * 0.01; pitch = Math.max(-0.2, Math.min(1.5, pitch + (ev.clientY - dragging[1]) * 0.01)); dragging = [ev.clientX, ev.clientY]; paint(); });
      canvas.addEventListener('pointerup', () => { dragging = null; });
      sel = el('select', { class: 'field-cc',  'data-dome-fe3': 'field' }, ...FIELDS.map(([v, k]) => el('option', { value: v }, t(k)))); sel.value = field; sel.onchange = () => { field = sel.value; paint(); };
      caseSel = el('select', { class: 'field-cc',  'data-dome-fe3': 'case' }); caseSel.onchange = () => { caseId = caseSel.value; paint(); };
      legend = el('p', { className: 'dome-note', 'data-dome-fe3-legend': '' });
    }
    caseSel.replaceChildren(...orderOf(fe).map((id) => el('option', { value: id }, caseName(t, id)))); caseSel.value = caseId;
    const insideBox = el('input', { type: 'checkbox', 'data-dome-fe3': 'inside' }); insideBox.checked = inside; insideBox.onchange = () => { inside = insideBox.checked; paint(); };
    picBox.replaceChildren(el('h5', {}, t('dome.fe3.pic')), el('div', { className: 'dome-row' }, caseSel, sel, el('label', { className: 'dome-note' }, insideBox, ' ' + t('dome.fe3.inside'))), canvas, legend);
    paint();
  }
  // 0.12.1 (finish): the two factors start from the design's own (the pack's `load.factor.temperature` / `.shrinkage`, or the dome panel's Factors section) until the person types one here
  gT.addEventListener('input', () => { gT.dataset.typed = '1'; }); gS.addEventListener('input', () => { gS.dataset.typed = '1'; });
  function update(r, c) {
    const porched = !!(r && r.built && r.built.layout.torus && r.built.layout.torus.part && (r.built.layout.torus.part.porches || []).length);
    porchSays.hidden = !porched; porchSays.textContent = porched ? t('dome.porch.notmeshed') : '';
    ctx = c;
    try { if (r && r.design) { if (!gT.dataset.typed && Number.isFinite(r.design.gammaTemp)) gT.value = String(r.design.gammaTemp); if (!gS.dataset.typed && Number.isFinite(r.design.gammaShrink)) gS.value = String(r.design.gammaShrink); } } catch { /* the boxes keep what they have */ }
    nonlin.update(r, c); more.update(r, c);
    try { wtSpecBtn.hidden = !(getSpec && specWindTable(getSpec())); } catch { wtSpecBtn.hidden = true; }
    stale = !!(fe && feKey !== key(r));
    if (fe && !stale) r.shell = fe;
    if (!fe) { body.replaceChildren(); picBox.replaceChildren(); canvas = null; return; }
    body.replaceChildren(...shellBlocks({ fe, r, t, el, table: c.table, U: c.U, fx: c.fx, shown: c.shown, system: c.system, stale }));
    if (picBox.childNodes.length === 0) draw(); else paint();
  }
  return { node, update, result: () => fe, run, state: () => ({ stale, running: !!job }), nonlinear: nonlin };
}

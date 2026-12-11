/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fe3nonpanel.js: "Buckling" and "Cracking and creep" under the Shell analysis section (0.12.1 DOME.13, lane fe3-nonlinear). Same conventions as fe3panel.js: every DOM node comes from the
 * helpers handed in (`el`, `table`), units go through units.js (`U`, `shown`), every string is a text key `dome.fe3.*`, nothing runs until the person presses a button.
 *
 *   bucklingBlocks({ bk, r, t, el, table, U, fx, shown, system }) / crackedBlocks(...)   the results of one run
 *   bucklingReportLines(bk, t, line, V, n) / crackedReportLines(...)                       the same figures for report.js
 *   mountNonlinearPanel({ t, el, getResult }) -> { node, update(r, ctx), buckling(), cracking() }    the two buttons, progress, cancel, the results and the coloured picture
 *
 * What the figures are: the linear buckling load of the PERFECT shell (it is not a safe load: real shells buckle far below it) and a SMEARED cracking model (where and how much the
 * stiffness falls, not crack widths): both are said in one plain sentence beside the figures, under the notice that a licensed engineer must design and check the dome.
 */
import { shellBuckling, shellCracking, ramp } from './fe3/index.js';

const STAGES = { mesh: [0, 0.03], elements: [0.03, 0.1], order: [0.13, 0.02], pattern: [0.15, 0.01], assemble: [0.16, 0.12], factor: [0.28, 0.3], solve: [0.58, 0.07], buckling: [0.65, 0.33], crack: [0.58, 0.4] };
const sci = (v) => (v === 0 ? '0' : Number(v).toExponential(1));
const caseName = (t, id) => (id === 'longterm' ? t('dome.fe3.cr.case.longterm') : id.startsWith('combo:') ? t('dome.fe3.case.combo', { name: t('dome.fe3.combo.' + id.slice(6)) }) : t('dome.fe3.case.' + id));

// ---------------------------------------------------------------------------------------------------------------- the results
export function bucklingBlocks({ bk, t, el, table, U, fx, system }) {
  const out = [], imp = system === 'imperial', st = bk.stats, tm = bk.timing;
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-bk-notice': '' }, t('dome.fe3.notice')));
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-bk-not': '' }, t('dome.fe3.bk.not')));
  out.push(el('p', { className: 'dome-note', 'data-dome-bk-what': '' }, t('dome.fe3.bk.what', { case: caseName(t, bk.case), load: U(bk.load.vertical, 'kN', 1), plan: U(bk.load.plan, 'm2', 1), surface: U(bk.load.surface, 'm2', 1), n: st.elements, nodes: st.nodes, eq: st.equations })));
  for (const n of bk.notes || []) out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.bk.note.' + n.code.replace(/^fe3\.buck\./, ''))));
  if (!bk.modes.length) { out.push(el('p', { className: 'dome-note', 'data-dome-bk-none': '' }, t('dome.fe3.bk.none'))); return out; }
  const hasK = bk.knockdown !== null, hasP = bk.modes.some((m) => m.pressurePlan !== null);
  out.push(table([{ head: true, cells: [t('dome.fe3.bk.col.mode'), t('dome.fe3.bk.col.lambda'), t('dome.fe3.bk.col.reduced'), ...(hasP ? [t('dome.fe3.bk.col.pplan'), t('dome.fe3.bk.col.psurf')] : []), t('dome.fe3.bk.col.res')] },
    ...bk.modes.map((m) => ({ cells: [String(m.n), fx(m.lambda, 1), hasK ? fx(m.reduced, 1) : t('dome.fe3.bk.noreduce'), ...(hasP ? [m.pressurePlan === null ? '–' : U(m.pressurePlan, 'kPa', imp ? 1 : 2), m.pressureSurface === null ? '–' : U(m.pressureSurface, 'kPa', imp ? 1 : 2)] : []), sci(m.residual)] }))], 'dome-num'));
  out.push(el('p', { className: 'dome-note', 'data-dome-bk-framing': '' }, hasK ? t('dome.fe3.bk.reduced', { k: fx(bk.knockdown, 3), v: fx(bk.modes[0].reduced, 1) }) : t('dome.fe3.bk.noreduce.line')));
  out.push(el('p', { className: 'dome-note', 'data-dome-bk-conv': '' }, t(bk.converged ? 'dome.fe3.bk.conv' : 'dome.fe3.bk.noconv', { steps: bk.steps, tol: sci(bk.tol), time: fx(tm.eigenMs, 0) })));
  if (bk.closed) {
    const ratio = bk.modes[0].lambda / bk.closed.ratio;
    out.push(el('p', { className: 'dome-note', 'data-dome-bk-closed': '' }, t(bk.closed.ring ? 'dome.fe3.bk.closed.ring' : 'dome.fe3.bk.closed', { classical: U(bk.closed.classical, 'kPa', imp ? 0 : 1), pressure: U(bk.closed.pressure, 'kPa', imp ? 1 : 3), ratio: fx(bk.closed.ratio, 1), shell: fx(bk.modes[0].lambda, 1), r: fx(ratio, 2) })));
    out.push(el('p', { className: 'dome-note', 'data-dome-bk-why': '' }, t('dome.fe3.bk.closed.why')));
  }
  return out;
}

export function crackedBlocks({ cr, t, el, table, U, fx, shown, system }) {
  const out = [], imp = system === 'imperial', unit = (u) => shown(1, u, system).unit, st = cr.stats;
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-cr-notice': '' }, t('dome.fe3.notice')));
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-cr-not': '' }, t('dome.fe3.cr.not')));
  if (cr.skipped) { out.push(el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.cr.needs'))); return out; }
  out.push(el('p', { className: 'dome-note', 'data-dome-cr-what': '' }, t('dome.fe3.cr.what', { case: caseName(t, cr.case), n: st.elements, nodes: st.nodes, eq: st.equations, ft: cr.tensile ? U(cr.tensile, 'MPa', 2) : '–', phi: cr.creep ? fx(cr.creep.phi, 2) : '–' })));
  out.push(el('p', { className: 'dome-note', 'data-dome-cr-bars': '' }, cr.bars ? (cr.bars.source === 'layout' ? t('dome.fe3.cr.bars.layout', { pieces: cr.bars.pieces, share: fx(100 * cr.bars.matched, 1), es: U(cr.bars.Es, 'MPa', 0) }) : t('dome.fe3.cr.bars', { dia: U(cr.bars.dia, 'mm', 1), spacing: U(cr.bars.spacing, 'mm', 0), es: U(cr.bars.Es, 'MPa', 0) })) : t('dome.fe3.cr.nobars.line')));
  if (cr.layers) out.push(el('p', { className: 'dome-note', 'data-dome-cr-layers': '' }, t('dome.fe3.cr.layers')));
  if (cr.creep) out.push(el('p', { className: 'dome-note', 'data-dome-cr-creep': '' }, t(cr.creep.applied ? 'dome.fe3.cr.creep' : 'dome.fe3.cr.creep.short', { phi: fx(cr.creep.phi, 2), eeff: U(cr.creep.Eeff, 'MPa', 0) })));
  for (const n of cr.notes || []) out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-cr-note': n.code }, t('dome.fe3.cr.note.' + n.code.replace(/^fe3\.crack\./, ''), n.vars || {})));
  const B = cr.before, C = cr.creepOnly, A = cr.after, rows = [];
  const mv = (x) => U(x, 'mm', 3), mo = (x) => U(x, 'kN·m/m', 3);
  rows.push([t('dome.fe3.cr.row.top'), mv(B.topMovement ? B.topMovement.mm : 0), C ? mv(C.topMovement ? C.topMovement.mm : 0) : '–', mv(A.topMovement ? A.topMovement.mm : 0)]);
  rows.push([t('dome.fe3.cr.row.maxu'), mv(B.maxMovement.mm), C ? mv(C.maxMovement.mm) : '–', mv(A.maxMovement.mm)]);
  rows.push([t('dome.fe3.cr.row.basem'), mo(B.baseMoment), C ? mo(C.baseMoment) : '–', mo(A.baseMoment)]);
  rows.push([t('dome.fe3.cr.row.basemmax'), mo(B.baseMomentMax), C ? mo(C.baseMomentMax) : '–', mo(A.baseMomentMax)]);
  rows.push([t('dome.fe3.cr.row.maxm'), mo(B.maxMoment), C ? mo(C.maxMoment) : '–', mo(A.maxMoment)]);
  out.push(table([{ head: true, cells: [t('dome.fe3.cr.col.figure'), t('dome.fe3.cr.col.before'), t('dome.fe3.cr.col.creep'), t('dome.fe3.cr.col.after')] }, ...rows.map((cells) => ({ cells }))], 'dome-num'));
  if (cr.cracked) {
    const k = cr.cracked, rr = [[t('dome.fe3.cr.row.share'), fx(100 * k.areaShare, 1) + ' %'], [t('dome.fe3.cr.row.facets'), t('dome.fe3.cr.facets', { n: k.facets, of: k.of, one: k.one, two: k.two })]];
    if (k.z0 !== null) rr.push([t('dome.fe3.cr.row.zone'), U(k.z0 / 1000, 'm', 2) + ' – ' + U(k.z1 / 1000, 'm', 2)]);
    if (cr.stiffness) rr.push([t('dome.fe3.cr.row.loss'), t('dome.fe3.cr.loss', { m: fx(100 * cr.stiffness.membraneLoss, 1), b: fx(100 * cr.stiffness.bendingLoss, 1), mc: fx(100 * cr.stiffness.inCrackedMembrane, 0), bc: fx(100 * cr.stiffness.inCrackedBending, 0) })]);
    if (cr.steel) rr.push([t('dome.fe3.cr.row.steel'), U(cr.steel.max, 'MPa', imp ? 0 : 1) + (cr.steel.allowable ? ' · ' + t('dome.fe3.cr.steel.vs', { allow: U(cr.steel.allowable, 'MPa', imp ? 0 : 0), ratio: fx(cr.steel.ratio, 2), over: cr.steel.over }) : ' · ' + t('dome.fe3.cr.steel.none')) + ' · ' + t('dome.fe3.at', { x: U(cr.steel.x / 1000, 'm', 2), y: U(cr.steel.y / 1000, 'm', 2), z: U(cr.steel.z / 1000, 'm', 2) })]);
    rr.push([t('dome.fe3.cr.row.passes'), t(cr.settled ? 'dome.fe3.cr.passes.settled' : 'dome.fe3.cr.passes.not', { n: cr.passes, mean: fx(100 * cr.meanChange, 2), max: fx(100 * cr.maxChange, 0), moving: fx(100 * cr.moving, 0) })]);
    out.push(table(rr.map((cells) => ({ cells })), 'dome-num'));
    if (k.bands.some((b) => b.share > 0)) out.push(table([{ head: true, cells: [t('dome.fe3.cr.col.height', { u: unit('m') }), t('dome.fe3.cr.col.cracked')] }, ...k.bands.map((b) => ({ cells: [fx(shown(b.z0 / 1000, 'm', system).value, 2) + ' – ' + fx(shown(b.z1 / 1000, 'm', system).value, 2), fx(100 * b.share, 0) + ' %'] }))], 'dome-num'));
  }
  out.push(el('p', { className: 'dome-note', 'data-dome-cr-time': '' }, t('dome.fe3.cr.time', { passes: cr.passes, pass: fx(cr.timing.passMs, 0), total: fx(cr.timing.totalMs, 0) })));
  return out;
}

/** The report lines (report.js). */
export function bucklingReportLines(bk, t, line, V, n) {
  const out = [''];
  out.push(line(t('dome.fe3.bk.title')), line(t('dome.fe3.notice')), line(t('dome.fe3.bk.not')));
  for (const m of bk.modes) out.push(line(t('dome.fe3.bk.col.mode') + ' ' + m.n, t('dome.fe3.bk.col.lambda'), n(m.lambda, 1), bk.knockdown !== null ? t('dome.fe3.bk.col.reduced') + ' ' + n(m.reduced, 1) : t('dome.fe3.bk.noreduce'), ...(m.pressurePlan !== null ? [t('dome.fe3.bk.col.pplan', { u: V(1, 'kPa')[1] }), ...V(m.pressurePlan, 'kPa', 2)] : [])));
  if (bk.closed) out.push(line(t('dome.fe3.bk.closed', { classical: V(bk.closed.classical, 'kPa', 1).join(' '), pressure: V(bk.closed.pressure, 'kPa', 3).join(' '), ratio: n(bk.closed.ratio, 1), shell: n(bk.modes[0] ? bk.modes[0].lambda : 0, 1), r: n(bk.modes[0] ? bk.modes[0].lambda / bk.closed.ratio : 0, 2) })));
  return out;
}
export function crackedReportLines(cr, t, line, V, n) {
  const out = [''];
  out.push(line(t('dome.fe3.cr.title')), line(t('dome.fe3.notice')), line(t('dome.fe3.cr.not')));
  if (cr.skipped) return out;
  const B = cr.before, A = cr.after;
  out.push(line(t('dome.fe3.cr.row.top'), ...V(B.topMovement ? B.topMovement.mm : 0, 'mm', 3), ...V(A.topMovement ? A.topMovement.mm : 0, 'mm', 3)));
  out.push(line(t('dome.fe3.cr.row.basem'), ...V(B.baseMoment, 'kN·m/m', 3), ...V(A.baseMoment, 'kN·m/m', 3)));
  if (cr.cracked) out.push(line(t('dome.fe3.cr.row.share'), n(100 * cr.cracked.areaShare, 1) + ' %'));
  if (cr.steel) out.push(line(t('dome.fe3.cr.row.steel'), ...V(cr.steel.max, 'MPa', 1)));
  out.push(line(t('dome.fe3.cr.row.passes'), t(cr.settled ? 'dome.fe3.cr.passes.settled' : 'dome.fe3.cr.passes.not', { n: cr.passes, mean: n(100 * cr.meanChange, 2), max: n(100 * cr.maxChange, 0), moving: n(100 * cr.moving, 0) })));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- the picture
/** Paint a mesh coloured by node values on a canvas; mode 'signed' (blue / red about zero, clipped at the 98th percentile of the size) or 'seq' (white to dark red, 0 to hi). → { lo, hi }. */
export function paintMesh(canvas, mesh, vals, { yaw, pitch, inside, kind = 'signed', hi: fixedHi = null }) {
  const W = canvas.width, H = canvas.height, g = canvas.getContext('2d'), m = mesh;
  g.clearRect(0, 0, W, H);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), V = (x, y, z) => { const a = x * cy - y * sy, b = x * sy + y * cy; return [a, b * sp + z * cp, -b * cp + z * sp]; };
  const abs = Float64Array.from(vals, (v) => Math.abs(v)).sort(), top = abs[Math.floor(0.98 * (abs.length - 1))] || abs[abs.length - 1] || 1, hi = fixedHi !== null ? fixedHi : top;
  const col = kind === 'signed' ? (v) => ramp(v, -hi, hi) : (v) => { const u = Math.min(1, Math.max(0, v / (hi || 1))); return [Math.round(240 - 25 * u), Math.round(240 - 190 * u), Math.round(240 - 200 * u)]; };
  const P = new Float64Array(3 * m.N); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let n = 0; n < m.N; n++) { const q = V(m.X[3 * n], m.X[3 * n + 1], m.X[3 * n + 2]); P[3 * n] = q[0]; P[3 * n + 1] = q[1]; P[3 * n + 2] = q[2]; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const k = (0.94 * Math.min(W, H)) / Math.max(x1 - x0, y1 - y0, 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, tri = [];
  for (let e = 0; e < m.M; e++) {
    const A = m.T[3 * e], B = m.T[3 * e + 1], C = m.T[3 * e + 2], ux = P[3 * B] - P[3 * A], uy = P[3 * B + 1] - P[3 * A + 1], vx = P[3 * C] - P[3 * A], vy = P[3 * C + 1] - P[3 * A + 1], facing = ux * vy - uy * vx > 0;
    if (facing === inside) continue;
    tri.push([e, (P[3 * A + 2] + P[3 * B + 2] + P[3 * C + 2]) / 3]);
  }
  tri.sort((p, q) => p[1] - q[1]);
  for (const [e] of tri) {
    const A = m.T[3 * e], B = m.T[3 * e + 1], C = m.T[3 * e + 2], c = col((vals[A] + vals[B] + vals[C]) / 3);
    g.fillStyle = 'rgb(' + c.join(',') + ')'; g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(W / 2 + (P[3 * A] - mx) * k, H / 2 - (P[3 * A + 1] - my) * k); g.lineTo(W / 2 + (P[3 * B] - mx) * k, H / 2 - (P[3 * B + 1] - my) * k); g.lineTo(W / 2 + (P[3 * C] - mx) * k, H / 2 - (P[3 * C + 1] - my) * k); g.closePath(); g.fill(); g.stroke();
  }
  return { lo: kind === 'signed' ? -hi : 0, hi };
}

// ---------------------------------------------------------------------------------------------------------------- the controls
export function mountNonlinearPanel({ t, el, getResult, onDone = null }) {
  let bk = null, cr = null, bkKey = '', crKey = '', job = null, ctx = null, yaw = -0.7, pitch = 0.6, inside = false, view = 'bk', modeSel = 1, crField = 'crack', dragging = null;
  const key = (r) => JSON.stringify([r.design, r.forceInput]);
  const bkCase = el('select', { class: 'field-cc',  'data-dome-fe3': 'bkCase' }), crCase = el('select', { class: 'field-cc',  'data-dome-fe3': 'crCase' });
  const prog = el('progress', { max: 1, value: 0, hidden: true, 'data-dome-nl-progress': '' }), stage = el('span', { className: 'dome-note', 'data-dome-nl-stage': '' }), status = el('p', { className: 'dome-note', 'data-dome-nl-status': '' });
  const bkBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-buckling' }, t('dome.fe3.bk.run')), crBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-cracking' }, t('dome.fe3.cr.run'));
  const cancelBtn = el('button', { type: 'button', className: 'btn-line', hidden: true, 'data-dome-act': 'fe3-nl-cancel' }, t('dome.fe3.cancel'));
  const bkOut = el('div', { 'data-dome-bk-out': '' }), crOut = el('div', { 'data-dome-cr-out': '' }), picBox = el('div', { 'data-dome-nl-pic': '' });
  const node = el('div', { className: 'dome-fe3 dome-fe3-nl', 'data-dome-fe3-nl': '' },
    el('h4', {}, t('dome.fe3.nl.title')),
    el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.notice')),
    el('p', { className: 'dome-note' }, t('dome.fe3.nl.help')),
    el('div', { className: 'dome-grid' },
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.bk.case')), bkCase),
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.fe3.cr.case')), crCase)),
    el('div', { className: 'dome-row' }, bkBtn, crBtn, cancelBtn, prog, stage), status,
    el('h5', {}, t('dome.fe3.bk.title')), bkOut, el('h5', {}, t('dome.fe3.cr.title')), crOut, picBox);
  const pct = (p) => { const [a, w] = STAGES[p.stage] || [0, 0]; return Math.min(1, a + w * (p.frac || 0)); };
  const busy = (on) => { bkBtn.disabled = crBtn.disabled = on; cancelBtn.hidden = !on; prog.hidden = !on; if (!on) { stage.textContent = ''; job = null; } };
  const launch = async (kind) => {
    const r = getResult(); if (!r || job) return;
    busy(true); prog.value = 0; status.textContent = ''; status.className = 'dome-note';
    const onProgress = (p) => { prog.value = pct(p); stage.textContent = t('dome.fe3.stage.' + p.stage); };
    const base = { detail: 1, onProgress };
    // the shell analysis' own settings are not shared: these runs use the default mesh and the load directions of the section above when it has been run
    const fe = r.shell && r.shell.input ? r.shell.input : {};
    const opts = { ...base, windDir: fe.windDir || 0, seismicDir: fe.seismicDir || 0, snowDir: fe.snowDir || 0, gammaTemp: fe.gammaTemp, gammaShrink: fe.gammaShrink, footing: fe.footing, ...(kind === 'buckling' ? { bucklingCase: bkCase.value === 'gravity' ? undefined : bkCase.value } : { crackCase: crCase.value === 'longterm' ? undefined : crCase.value, detail: 1.4 }) };
    job = kind === 'buckling' ? shellBuckling(r, opts) : shellCracking(r, opts);
    const mine = job;
    try {
      const res = await mine;
      if (kind === 'buckling') { bk = res; bkKey = key(r); r.buckling = res; view = 'bk'; modeSel = 1; } else { cr = res; crKey = key(r); r.cracking = res; view = 'cr'; }
      status.textContent = t('dome.fe3.done', { ms: Math.round(res.timing.totalMs), how: t('dome.fe3.how.' + (mine.how() || 'direct')) });
      render(); if (ctx) paintAll();
      if (onDone) { try { onDone(res); } catch { /* the panel's own redraw never stops a result */ } }
    } catch (err) {
      status.textContent = (err && err.cancelled) || (err && err.message === 'cancelled') ? t('dome.fe3.cancelled') : t('dome.fe3.failed', { why: String((err && err.message) || err) });
      status.className = 'dome-note dome-err';
    } finally { busy(false); }
  };
  bkBtn.onclick = () => launch('buckling'); crBtn.onclick = () => launch('cracked');
  cancelBtn.onclick = () => { if (job) job.cancel(); };

  let canvas = null, legend = null;
  function paintAll() {
    if (!canvas) return;
    const res = view === 'bk' ? bk : cr; if (!res || !res.fields) return;
    const sys = ctx ? ctx.system : 'metric', sh = ctx ? ctx.shown : (v, u) => ({ value: v, unit: u });
    if (view === 'bk') {
      const f = res.fields['mode' + modeSel]; if (!f) return;
      paintMesh(canvas, res.mesh, f, { yaw, pitch, inside, kind: 'signed' });
      legend.textContent = t('dome.fe3.bk.legend', { n: modeSel, lambda: res.modes[modeSel - 1] ? String(Number(res.modes[modeSel - 1].lambda.toPrecision(4))) : '' });
    } else {
      const f = res.fields[crField]; if (!f) return;
      const hi = crField === 'crack' ? 2 : crField === 'loss' ? 1 : null;
      const p = paintMesh(canvas, res.mesh, crField === 'steel' ? Float64Array.from(f, (v) => Math.abs(v)) : f, { yaw, pitch, inside, kind: 'seq', hi });
      legend.textContent = t('dome.fe3.cr.legend.' + crField, { hi: crField === 'steel' ? String(Number(sh(p.hi, 'MPa', sys).value.toPrecision(3))) + ' ' + sh(1, 'MPa', sys).unit : '' });
    }
  }
  function picture() {
    const res = view === 'bk' ? bk : cr;
    if (!res || !res.fields) { picBox.replaceChildren(); canvas = null; return; }
    if (!canvas) {
      canvas = el('canvas', { width: 420, height: 320, className: 'dome-fe3-canvas', 'data-dome-nl-canvas': '', style: 'width:100%;max-width:420px;background:#fff;border:1px solid #ccc;touch-action:none' });
      canvas.addEventListener('pointerdown', (ev) => { dragging = [ev.clientX, ev.clientY]; try { canvas.setPointerCapture(ev.pointerId); } catch { /* not every host */ } });
      canvas.addEventListener('pointermove', (ev) => { if (!dragging) return; yaw += (ev.clientX - dragging[0]) * 0.01; pitch = Math.max(-0.2, Math.min(1.5, pitch + (ev.clientY - dragging[1]) * 0.01)); dragging = [ev.clientX, ev.clientY]; paintAll(); });
      canvas.addEventListener('pointerup', () => { dragging = null; });
      legend = el('p', { className: 'dome-note', 'data-dome-nl-legend': '' });
    }
    const sel = el('select', { class: 'field-cc',  'data-dome-nl': 'view' });
    if (bk) sel.append(el('option', { value: 'bk' }, t('dome.fe3.bk.title')));
    if (cr && cr.fields) sel.append(el('option', { value: 'cr' }, t('dome.fe3.cr.title')));
    sel.value = view; sel.onchange = () => { view = sel.value; picture(); };
    const sub = el('select', { class: 'field-cc',  'data-dome-nl': 'sub' });
    if (view === 'bk') for (const m of bk.modes) sub.append(el('option', { value: String(m.n) }, t('dome.fe3.bk.modeopt', { n: m.n })));
    else for (const f of ['crack', 'loss', 'steel']) sub.append(el('option', { value: f }, t('dome.fe3.cr.field.' + f)));
    sub.value = view === 'bk' ? String(modeSel) : crField; sub.onchange = () => { if (view === 'bk') modeSel = Number(sub.value); else crField = sub.value; paintAll(); };
    const insideBox = el('input', { type: 'checkbox', 'data-dome-nl': 'inside' }); insideBox.checked = inside; insideBox.onchange = () => { inside = insideBox.checked; paintAll(); };
    picBox.replaceChildren(el('h5', {}, t('dome.fe3.nl.pic')), el('div', { className: 'dome-row' }, sel, sub, el('label', { className: 'dome-note' }, insideBox, ' ' + t('dome.fe3.inside'))), canvas, legend);
    paintAll();
  }
  function render() {
    const r = getResult(); if (!r || !ctx) return;
    const common = { t, el, table: ctx.table, U: ctx.U, fx: ctx.fx, shown: ctx.shown, system: ctx.system, r };
    bkOut.replaceChildren(...(bk ? [...(bkKey !== key(r) ? [el('p', { className: 'dome-note dome-err', 'data-dome-nl-stale': '' }, t('dome.fe3.stale'))] : []), ...bucklingBlocks({ bk, ...common })] : []));
    crOut.replaceChildren(...(cr ? [...(crKey !== key(r) ? [el('p', { className: 'dome-note dome-err', 'data-dome-nl-stale': '' }, t('dome.fe3.stale'))] : []), ...crackedBlocks({ cr, ...common })] : []));
    picture();
  }
  function fillCases(r) {
    const d = r.design, ids = [['gravity', t('dome.fe3.bk.case.gravity')], ['dead', t('dome.fe3.case.dead')]];
    if (d.snow > 0) ids.push(['snow', t('dome.fe3.case.snow')]);
    if (d.wind > 0) ids.push(['wind', t('dome.fe3.case.wind')]);
    if (d.seismic > 0) ids.push(['seismic', t('dome.fe3.case.seismic')]);
    const keep = bkCase.value || 'gravity'; bkCase.replaceChildren(...ids.map(([v, l]) => el('option', { value: v }, l))); bkCase.value = ids.some(([v]) => v === keep) ? keep : 'gravity';
    const cids = [['longterm', t('dome.fe3.cr.case.longterm')], ['dead', t('dome.fe3.case.dead')]]; if (d.snow > 0) cids.push(['snow', t('dome.fe3.case.snow')]);
    const keep2 = crCase.value || 'longterm'; crCase.replaceChildren(...cids.map(([v, l]) => el('option', { value: v }, l))); crCase.value = cids.some(([v]) => v === keep2) ? keep2 : 'longterm';
  }
  let lastCases = '';
  function update(r, c) {
    ctx = c;
    const sig = JSON.stringify([r.design.snow > 0, r.design.wind > 0, r.design.seismic > 0]);
    if (sig !== lastCases) { lastCases = sig; fillCases(r); }
    if (bk && bkKey === key(r)) r.buckling = bk;   // kept on the result while the design is the same one, so the forces section and the report can read it
    if (cr && crKey === key(r)) r.cracking = cr;
    if (bk || cr) render();
    const fi = r.forceInput || {}, can = (fi.tensile || 0) > 0 || (fi.creep || 0) > 0;
    crBtn.title = can ? '' : t('dome.fe3.cr.needs');
  }
  return { node, update, buckling: () => bk, cracking: () => cr, run: launch };
}

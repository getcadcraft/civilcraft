/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fe3shellpanel.js: "More shell checks" under the Shell analysis section (0.12.1 DOME.33, row DOME.15 lane shell). Same conventions as fe3nonpanel.js: every DOM node comes from the
 * helpers handed in (`el`, `table`), units go through the formatters of the host panel (`U`, `fx`), every string is a text key `dome.fe3x.*`, nothing runs until a button is pressed.
 *
 *   The settings (imperfection, following pressure, tension stiffening, foam and membrane layers, soil) are shared with every run of the section: they are stored with
 *   `setExtras()` in fe3/index.js, which shellInput() reads. The two buttons here run imperfect buckling (fe3/nonlin.js) and the opening-corner convergence table (fe3/convergence.js).
 *   Starting figures are shown in the boxes as placeholders, each one named OURS or with its sheet: the person types over them (layers.js).
 */
import { shellImperfect, shellImperfectConv, shellCorners, setExtras } from './fe3/index.js';
import { LAYER_START, GROUND_START } from './fe3/layers.js';

const STAGES = { mesh: [0, 0.03], elements: [0.03, 0.1], order: [0.13, 0.02], pattern: [0.15, 0.01], assemble: [0.16, 0.12], factor: [0.28, 0.3], solve: [0.58, 0.07], buckling: [0.65, 0.33], imperfect: [0, 0.98], corners: [0, 0.98], crack: [0.58, 0.4], bars: [0.5, 0.05] };
const IN = 25.4, FT = 304.8, fx0 = (v, n) => (Math.round(v * 10 ** n) / 10 ** n).toString();

export function mountMorePanel({ t, el, getResult }) {
  let job = null, ctx = null, imp = null, cor = null, conv = null, impKey = '', corKey = '', convKey = '';
  const key = (r) => JSON.stringify([r.design, r.forceInput]);
  const num = (ph, name, extra = {}) => el('input', { class: 'field-cc',  type: 'number', step: 'any', min: '0', placeholder: ph, 'data-dome-more': name, ...extra });
  const impBox = num('', 'imperfection'), follow = el('input', { type: 'checkbox', 'data-dome-more': 'following' }), beta = num('0', 'tsBeta');
  const foamOn = el('input', { type: 'checkbox', 'data-dome-more': 'foam' }), memOn = el('input', { type: 'checkbox', 'data-dome-more': 'membrane' });
  const foamE = num(String(LAYER_START.foamE), 'foamE'), foamRho = num(String(LAYER_START.foamRho), 'foamRho'), memE = num(String(LAYER_START.membraneE), 'membraneE'), memW = num(String(LAYER_START.membraneWeight), 'membraneWeight'), soil = num('', 'soilK');
  const ground = num('', 'ground'), soilKh = num(String(GROUND_START.kh), 'soilKh'), earthK0 = num(String(GROUND_START.K0), 'earthK0'), soilGamma = num(String(GROUND_START.gamma), 'soilGamma'), settle = num('3', 'settle');
  const caseSel = el('select', { class: 'field-cc',  'data-dome-more': 'case' });
  const prog = el('progress', { max: 1, value: 0, hidden: true, 'data-dome-more-progress': '' }), stage = el('span', { className: 'dome-note', 'data-dome-more-stage': '' }), status = el('p', { className: 'dome-note', 'data-dome-more-status': '' });
  const impBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-imperfect' }, t('dome.fe3x.imp.run')), corBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-corners' }, t('dome.fe3x.cor.run')), convBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'fe3-imperfect-conv' }, t('dome.fe3x.conv.run'));
  const cancelBtn = el('button', { type: 'button', className: 'btn-line', hidden: true, 'data-dome-act': 'fe3-more-cancel' }, t('dome.fe3.cancel'));
  const impOut = el('div', { 'data-dome-imp-out': '' }), corOut = el('div', { 'data-dome-cor-out': '' }), convOut = el('div', { 'data-dome-conv-out': '' });
  const field = (label, ctl, hint) => el('label', { className: 'dome-field' }, el('span', {}, label), ctl, hint ? el('span', { className: 'dome-note' }, hint) : null);
  const node = el('div', { className: 'dome-fe3 dome-fe3-more', 'data-dome-fe3-more': '' },
    el('h4', {}, t('dome.fe3x.title')),
    el('p', { className: 'dome-note dome-warn' }, t('dome.fe3.notice')),
    el('p', { className: 'dome-note' }, t('dome.fe3x.help')),
    el('div', { className: 'dome-grid' },
      field(t('dome.fe3x.imp.amp'), impBox, t('dome.fe3x.imp.amp.hint')),
      field(t('dome.fe3x.case'), caseSel),
      field(t('dome.fe3x.beta'), beta, t('dome.fe3x.beta.hint')),
      field(t('dome.fe3x.soil'), soil, t('dome.fe3x.soil.hint', { k: String(LAYER_START.soilK) }))),
    el('label', { className: 'dome-note' }, follow, ' ' + t('dome.fe3x.follow')),
    el('p', { className: 'dome-note' }, el('strong', {}, t('dome.fe3x.layers')), ' ', t('dome.fe3x.layers.help')),
    el('div', { className: 'dome-row' }, el('label', { className: 'dome-note' }, foamOn, ' ' + t('dome.fe3x.foam')), el('label', { className: 'dome-note' }, memOn, ' ' + t('dome.fe3x.membrane'))),
    el('div', { className: 'dome-grid' },
      field(t('dome.fe3x.foamE'), foamE), field(t('dome.fe3x.foamRho'), foamRho), field(t('dome.fe3x.memE'), memE), field(t('dome.fe3x.memW'), memW)),
    el('p', { className: 'dome-note', 'data-dome-more-starts': '' }, t('dome.fe3x.starts')),
    el('div', { className: 'dome-grid' },
      field(t('dome.fe3x.ground'), ground, t('dome.fe3x.ground.hint')), field(t('dome.fe3x.ground.kh'), soilKh), field(t('dome.fe3x.ground.k0'), earthK0), field(t('dome.fe3x.ground.gamma'), soilGamma)),
    el('p', { className: 'dome-note', 'data-dome-more-gstarts': '' }, t('dome.fe3x.ground.starts')),
    el('p', { className: 'dome-note' }, t('dome.fe3x.conv.help')),
    el('div', { className: 'dome-grid' }, field(t('dome.fe3x.conv.settle'), settle, t('dome.fe3x.conv.settle.hint'))),
    el('div', { className: 'dome-row' }, impBtn, convBtn, corBtn, cancelBtn, prog, stage), status,
    el('h5', {}, t('dome.fe3x.imp.title')), impOut, el('h5', {}, t('dome.fe3x.conv.title')), convOut, el('h5', {}, t('dome.fe3x.cor.title')), corOut);

  const extras = () => {
    const v = (b) => (b.value === '' ? undefined : Number(b.value));
    const imperial = ctx && ctx.system === 'imperial';
    setExtras({
      ground: ground.value === '' ? undefined : Number(ground.value) * (imperial ? FT : 1000), soilKh: v(soilKh), earthK0: v(earthK0), soilGamma: v(soilGamma),
      following: follow.checked, imperfection: impBox.value === '' ? undefined : Number(impBox.value) * (imperial ? IN : 1), tsBeta: v(beta) || 0, soilK: v(soil) || 0,
      layers: foamOn.checked || memOn.checked ? { foam: foamOn.checked, membrane: memOn.checked, foamE: v(foamE), foamRho: v(foamRho), membraneE: v(memE), membraneWeight: v(memW) } : null,
    });
  };
  for (const c of [impBox, follow, beta, soil, ground, soilKh, earthK0, soilGamma, foamOn, memOn, foamE, foamRho, memE, memW]) c.addEventListener('change', extras);

  const pct = (p) => { const [a, w] = STAGES[p.stage] || [0, 0]; return Math.min(1, a + w * (p.frac || 0)); };
  const busy = (on) => { impBtn.disabled = corBtn.disabled = convBtn.disabled = on; cancelBtn.hidden = !on; prog.hidden = !on; if (!on) { stage.textContent = ''; job = null; } };
  const launch = async (kind) => {
    const r = getResult(); if (!r || job) return;
    extras(); busy(true); prog.value = 0; status.textContent = ''; status.className = 'dome-note';
    const t0 = Date.now(), say = (text) => { status.textContent = ''; try { globalThis.dispatchEvent(new CustomEvent('cc-dome-say', { detail: { text } })); } catch { /* no page */ } };   // the panel's one status line (role=status) carries the progress; this section's own line is for the result
    const onProgress = (p) => {
      prog.value = kind === 'imperfectConv' && p.stage === 'imperfect' ? Math.min(1, p.frac || 0) : pct(p); stage.textContent = t('dome.fe3.stage.' + p.stage);
      if (kind === 'imperfect' || kind === 'imperfectConv') {
        const sec = fx0((Date.now() - t0) / 1000, 0);
        say(p.stage === 'imperfect' && p.lambda !== undefined ? t(kind === 'imperfectConv' ? 'dome.fe3x.imp.progress.mesh' : 'dome.fe3x.imp.progress', { share: fx0(100 * p.lambda, 0), sec, level: p.level || 1, levels: p.levels || 1 }) : t('dome.fe3x.imp.progress.set', { sec }));
      }
    };
    const fe = r.shell && r.shell.input ? r.shell.input : {};
    const opts = { detail: kind === 'corners' ? 1.4 : 2.4, base: 2.4, settle: Number(settle.value) > 0 ? Number(settle.value) / 100 : undefined, onProgress, windDir: fe.windDir || 0, seismicDir: fe.seismicDir || 0, snowDir: fe.snowDir || 0, bucklingCase: caseSel.value === 'gravity' ? undefined : caseSel.value, convCase: caseSel.value === 'gravity' ? undefined : caseSel.value };
    job = kind === 'imperfect' ? shellImperfect(r, opts) : kind === 'imperfectConv' ? shellImperfectConv(r, opts) : shellCorners(r, opts);
    const mine = job;
    try {
      const res = await mine;
      if (kind === 'imperfect') { imp = res; impKey = key(r); } else if (kind === 'imperfectConv') { conv = res; convKey = key(r); } else { cor = res; corKey = key(r); }
      status.textContent = t('dome.fe3.done', { ms: Math.round(res.timing.totalMs), how: t('dome.fe3.how.' + (mine.how() || 'direct')) });
      render();
    } catch (err) {
      status.textContent = (err && err.cancelled) || (err && err.message === 'cancelled') ? t('dome.fe3.cancelled') : t('dome.fe3.failed', { why: String((err && err.message) || err) });
      status.className = 'dome-note dome-err';
    } finally { busy(false); }
  };
  impBtn.onclick = () => launch('imperfect'); corBtn.onclick = () => launch('corners'); convBtn.onclick = () => launch('imperfectConv');
  cancelBtn.onclick = () => { if (job) job.cancel(); };

  function render() {
    const r = getResult(); if (!r || !ctx) return;
    const { el: _e, table, U, fx } = ctx, imperial = ctx.system === 'imperial', stale = (k) => (k !== key(r) ? [el('p', { className: 'dome-note dome-err', 'data-dome-more-stale': '' }, t('dome.fe3.stale'))] : []);
    impOut.replaceChildren(...(imp ? [...stale(impKey), ...impBlocks({ imp, t, el, table, U, fx, imperial })] : []));
    corOut.replaceChildren(...(cor ? [...stale(corKey), ...cornerBlocks({ cor, t, el, table, fx })] : []));
    convOut.replaceChildren(...(conv ? [...stale(convKey), ...convBlocks({ conv, t, el, table, fx, imperial })] : []));
  }
  let lastCases = '';
  function update(r, c) {
    ctx = c;
    const sig = JSON.stringify([r.design.snow > 0, r.design.wind > 0, r.design.seismic > 0]);
    if (sig !== lastCases) {
      lastCases = sig; const d = r.design, ids = [['gravity', t('dome.fe3.bk.case.gravity')], ['dead', t('dome.fe3.case.dead')]];
      if (d.snow > 0) ids.push(['snow', t('dome.fe3.case.snow')]); if (d.wind > 0) ids.push(['wind', t('dome.fe3.case.wind')]);
      const keep = caseSel.value || 'gravity'; caseSel.replaceChildren(...ids.map(([v, l]) => el('option', { value: v }, l))); caseSel.value = ids.some(([v]) => v === keep) ? keep : 'gravity';
    }
    impBox.placeholder = String(Math.round(((r.design.shell / 2) / (c.system === 'imperial' ? IN : 1)) * 100) / 100);
    impBox.title = t('dome.fe3x.imp.amp.unit', { unit: c.system === 'imperial' ? 'in' : 'mm' });
    ground.title = t('dome.fe3x.imp.amp.unit', { unit: c.system === 'imperial' ? 'ft' : 'm' });
    if (imp || cor || conv) render();
  }
  extras();
  return { node, update, imperfect: () => imp, corners: () => cor, converge: () => conv, run: launch };
}

// ---------------------------------------------------------------------------------------------------------------- the results
export function impBlocks({ imp, t, el, table, U, fx, imperial }) {
  const out = [], mm = (v) => (imperial ? fx(v / IN, 2) + ' in' : fx(v, 1) + ' mm');
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-imp-not': '' }, t('dome.fe3x.imp.not')));
  if (imp.clean === null || imp.clean === undefined) { out.push(el('p', { className: 'dome-note', 'data-dome-imp-none': '' }, t('dome.fe3x.imp.none'))); return out; }
  out.push(el('p', { className: 'dome-note', 'data-dome-imp-sum': '' }, t('dome.fe3x.imp.sum', { case: imp.case, clean: fx(imp.clean, 1), limit: fx(imp.limit, 1), kd: fx(imp.knockdown, 3), amp: mm(imp.amp), from: t('dome.fe3x.from.' + imp.ampFrom), follow: t(imp.following ? 'dome.fe3x.follow.on' : 'dome.fe3x.follow.off'), steps: imp.steps, nodes: imp.mesh ? imp.mesh.N : 0 })));
  out.push(el('p', { className: imp.budget ? 'dome-note dome-warn' : 'dome-note', 'data-dome-imp-limit': '' }, t(imp.budget ? 'dome.fe3x.imp.budget' : imp.limited ? 'dome.fe3x.imp.limited' : 'dome.fe3x.imp.nolimit', { share: fx(100 * imp.knockdown, 1) })));
  out.push(el('p', { className: 'dome-note dome-warn', 'data-dome-imp-indicative': '' }, t('dome.fe3x.imp.indicative', { iters: imp.iterations === undefined ? 0 : imp.iterations, halv: imp.halvings === undefined ? 0 : imp.halvings, tol: imp.tol ? imp.tol.toExponential(0) : '1e-4' })));
  const rows = [], pick = imp.path.length > 8 ? imp.path.filter((_, i) => i % Math.ceil(imp.path.length / 8) === 0 || i === imp.path.length - 1) : imp.path;
  for (const p of pick) rows.push({ cells: [fx(100 * p.share, 1) + ' %', fx(p.lambda, 1), mm(p.move)] });
  if (rows.length) out.push(table([{ head: true, cells: [t('dome.fe3x.imp.col.share'), t('dome.fe3x.imp.col.lambda'), t('dome.fe3x.imp.col.move')] }, ...rows], 'dome-num'));
  for (const n of imp.notes || []) out.push(el('p', { className: 'dome-note', 'data-dome-imp-note': n.code }, t('dome.fe3x.imp.note.' + n.code.replace(/^fe3\./, '').replace(/\./g, '_'))));
  return out;
}

export function cornerBlocks({ cor, t, el, table, fx }) {
  const out = [];
  out.push(el('p', { className: 'dome-note', 'data-dome-cor-sum': '' }, t('dome.fe3x.cor.sum', { case: cor.case, tol: fx(100 * cor.tol, 0), worst: fx(100 * cor.worst, 2), n: cor.refines.length })));
  out.push(el('p', { className: cor.settled ? 'dome-note' : 'dome-note dome-warn', 'data-dome-cor-settled': String(cor.settled) }, t(cor.settled ? 'dome.fe3x.cor.settled' : 'dome.fe3x.cor.unsettled')));
  out.push(table([{ head: true, cells: [t('dome.fe3x.cor.col.refine'), t('dome.fe3x.cor.col.nodes'), t('dome.fe3x.cor.col.time')] }, ...cor.steps.map((s) => ({ cells: [fx(s.refine, 1), String(s.nodes), fx(s.ms / 1000, 1) + ' s'] }))], 'dome-num'));
  for (const o of cor.openings) {
    out.push(el('p', { className: 'dome-note', 'data-dome-cor-open': String(o.n) }, el('strong', {}, t('dome.fe3x.cor.opening', { n: o.n })), ' ', t('dome.fe3x.cor.open.sum', { worst: fx(100 * o.worst, 2) })));
    out.push(el('div', { style: 'overflow-x:auto' }, table([{ head: true, cells: [t('dome.fe3x.cor.col.item'), ...cor.refines.map((v) => fx(v, 1)), t('dome.fe3x.cor.col.change'), t('dome.fe3x.cor.col.quote')] },
      ...o.items.map((it) => ({ cells: [it.label, ...it.values.map((v) => fx(v, 3)), fx(100 * it.change, 1) + ' %', fx(it.extrapolated, 3)] }))], 'dome-num')));
  }
  out.push(el('p', { className: 'dome-note', 'data-dome-cor-how': '' }, t('dome.fe3x.cor.how')));
  return out;
}

/** The knock-down against the mesh: the table of the meshes, the trend and what to read from it. */
export function convBlocks({ conv, t, el, table, fx, imperial }) {
  const out = [], mm = (v) => (imperial ? fx(v / IN, 2) + ' in' : fx(v, 1) + ' mm'), rows = conv.levels, tr = conv.trend, pct = (v) => fx(100 * v, 1);
  if (!rows.length) { out.push(el('p', { className: 'dome-note', 'data-dome-conv-none': '' }, t('dome.fe3x.imp.none'))); return out; }
  out.push(el('p', { className: 'dome-note', 'data-dome-conv-sum': '' }, t('dome.fe3x.conv.sum', { case: conv.case, amp: conv.amp === null ? '' : mm(conv.amp), from: t('dome.fe3x.from.' + conv.ampFrom), n: rows.length, n0: rows[0].nodes, n1: rows[rows.length - 1].nodes, list: rows.map((r) => fx(r.knockdown, 3)).join(', ') })));
  const lo = Math.min(...rows.map((r) => r.knockdown)), hi = Math.max(...rows.map((r) => r.knockdown)), last = tr.last === null ? 0 : tr.last;
  const vars = { last: pct(last), tol: fx(100 * tr.tol, 0), ext: tr.extrapolated === null ? '' : fx(tr.extrapolated, 3), lo: fx(lo, 3), hi: fx(hi, 3) };
  out.push(el('p', { className: conv.verdict === 'settled' ? 'dome-note' : 'dome-note dome-warn', 'data-dome-conv-verdict': conv.verdict }, t('dome.fe3x.conv.' + conv.verdict, vars)));
  out.push(el('div', { style: 'overflow-x:auto' }, table([{ head: true, cells: [t('dome.fe3x.conv.col.mesh'), t('dome.fe3x.conv.col.nodes'), t('dome.fe3x.conv.col.clean'), t('dome.fe3x.conv.col.limit'), t('dome.fe3x.conv.col.kd'), t('dome.fe3x.conv.col.change'), t('dome.fe3x.conv.col.time')] },
    ...rows.map((r, i) => ({ cells: [String(i + 1), String(r.nodes), fx(r.clean, 0), fx(r.limit, 0), fx(r.knockdown, 3), i ? fx(100 * tr.changes[i - 1], 1) + ' %' : '', fx(r.ms / 1000, 1) + ' s'] }))], 'dome-num')));
  for (const n of conv.notes || []) out.push(el('p', { className: 'dome-note', 'data-dome-conv-note': n.code }, t('dome.fe3x.conv.note.' + n.code.replace(/^fe3\./, '').replace(/\./g, '_'))));
  return out;
}

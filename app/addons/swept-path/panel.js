/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Swept path tab (0.10 SW.4-SW.8): folds for Vehicle, Run, Clearance, Roundabout, Parking and Notes, over the alignments, lines and
 * parcels already in the project. Results are drawn into the project as plain feature lines on request (Stamp), one undo step each.
 */
import { writeDxf } from '../../dxf.js';
import { el, field, numInput, select, table, download, runPicture } from './ui.js';
import { mountDrive } from './drive.js';
import { elevationOf, carry, zAtPoint } from './vertical.js';   // 0.12 SW.4: heights along a run, from the profile

const fx = (v, d = 2) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: d }) : '–');
const MAX_STAMP = 600;
const thin = (P, n = 600) => { const k = Math.max(1, Math.ceil(P.length / n)); return P.filter((_, i) => i % k === 0 || i === P.length - 1); };

export function mountPanel(ctx, root) {
  const { t, SP, core, feat } = ctx;
  const U = () => ctx.units();
  const u = () => (U() === 'm' ? 'm' : 'ft');
  const status = el('p', { className: 'sp-note', role: 'status' });
  const say = (m) => { status.textContent = m || ''; };
  const P = () => ctx.project();
  const fold = (title, ...kids) => el('details', {}, el('summary', {}, title), ...kids);

  // ---------------- vehicles: the packs, and the person's own
  const mine = () => { try { return (ctx.api.storage.get('vehicles') || []).map((v) => SP.cleanVehicle(v)).filter((v) => !v.error); } catch { return []; } };
  const allVehicles = () => [...ctx.packs.flatMap((p) => p.vehicles.map((v) => ({ ...v, pack: p.name, packId: p.id }))), ...mine().map((v) => ({ ...v, pack: t('sp.mine'), packId: 'mine' }))];
  const vehSel = el('select', {}), vehNote = el('p', { className: 'sp-note' }), figBox = el('div', { className: 'sp-figs' }),   // DC.127: cited figures, each "not checked" until a person ticks it
    vehJson = el('textarea', { rows: 9, spellcheck: 'false' });
  const vehicle = () => allVehicles().find((v) => v.key === vehSel.value) || null;
  const fillVeh = () => {
    const keep = vehSel.value;
    vehSel.replaceChildren(...allVehicles().map((v) => el('option', { value: v.key }, `${v.name} — ${v.kind}${v.verified ? '' : ' · ' + t('sp.unverified')}`)));
    if (keep && allVehicles().some((x) => x.key === keep)) vehSel.value = keep;   // rebuilding the list must not throw the choice away
    const v = vehicle();
    vehNote.replaceChildren(v ? el('span', { className: v.verified ? '' : 'sp-warn' }, v.verified ? t('sp.verified', { src: v.source }) : t('sp.placeholder') + (v.uncited?.length ? ' ' + t('sp.uncited', { list: v.uncited.join(', ') }) : '')) : '');
    if (v) { const { pack, packId, ...rest } = v; vehJson.value = JSON.stringify(rest, null, 1); }
    fillFigs(v);
  };
  // DC.127: the cited figures of a vehicle with their sources; a tick is the person's, kept here (never in the pack) with the date
  const ticks = () => { try { return ctx.api.storage.get('figure-ticks') || {}; } catch { return {}; } };
  const fillFigs = (v) => {
    if (!v || !v.figures?.length) { figBox.replaceChildren(v?.figureProblems?.length ? el('p', { className: 'sp-warn' }, t('sp.fig.dropped', { list: v.figureProblems.join('; ') })) : ''); return; }
    const tk = ticks(), st = SP.figureStatus(v.packId, v, tk);
    const rows = v.figures.map((f) => {
      const id = v.packId + '/' + v.key + '/' + f.field, on = !!tk[id];
      const box = el('input', { type: 'checkbox', checked: on, dataset: { spFig: id }, 'aria-label': t('sp.fig.tick', { field: f.field }) });
      box.onchange = () => { const x = ticks(); if (box.checked) x[id] = new Date().toISOString().slice(0, 10); else delete x[id]; ctx.api.storage.set('figure-ticks', x); fillFigs(vehicle()); };
      // i18n-ignore: rel attribute value
      return { cls: on ? '' : 'bad', cells: [f.field, `${f.value} ${f.unit}`, el('span', {}, `${f.source.document}, ${f.source.section}; `, el('a', { href: f.source.url, target: '_blank', rel: 'noopener noreferrer' }, t('sp.fig.link')), `; ${t('sp.fig.read', { date: f.source.read_on })}`), el('label', {}, box, ' ', on ? t('sp.fig.checked', { date: tk[id] }) : t('sp.fig.notchecked'))] };
    });
    figBox.replaceChildren(el('p', { className: st.all ? '' : 'sp-warn', dataset: { spFigStatus: st.all ? 'all' : 'some' } }, t(st.all ? 'sp.fig.all' : 'sp.fig.some', { n: st.checked, total: st.total })), table([t('sp.fig.field'), t('sp.fig.value'), t('sp.fig.source'), t('sp.fig.check')], rows));
  };
  vehSel.onchange = fillVeh;
  const vehOut = el('p', { className: 'sp-note' });
  const saveVeh = () => {
    let raw; try { raw = JSON.parse(vehJson.value); } catch { vehOut.textContent = t('sp.err.json'); return; }
    raw.verified = false; raw.key = String(raw.key || '').startsWith('my-') ? raw.key : 'my-' + String(raw.key || 'vehicle').replace(/^my-/, '');
    const v = SP.cleanVehicle(raw); if (v.error) { vehOut.textContent = t('sp.err.vehicle', { why: v.error }); return; }
    const list = mine().filter((x) => x.key !== v.key); list.push(v); ctx.api.storage.set('vehicles', list);
    fillVeh(); vehSel.value = v.key; fillVeh(); vehOut.textContent = t('sp.veh.saved', { name: v.name });
  };
  const vehicles = fold(t('sp.sec.vehicle'), field(t('sp.vehicle'), vehSel), vehNote, figBox,
    el('p', { className: 'sp-note' }, t('sp.veh.help')), field(t('sp.veh.json'), vehJson),
    el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', onclick: saveVeh }, t('sp.veh.save')),
      el('button', { type: 'button', className: 'btn-line', onclick: () => download('vehicle.json', vehJson.value, 'application/json') }, t('sp.veh.export'))), vehOut);

  // ---------------- paths and obstacles from the project
  const pathSources = () => {
    const p = P(), s = p?.state; if (!s) return [];
    const out = [];
    // vert(): where the heights of a run come from (vertical.js): an alignment's design profile, else the ground on its centre line; a line's own z
    const alignVert = (a) => () => { const al = p.alignment(a), prof = p.designProfile(a); let ground = null; if (!prof?.ok) { const sf = p.eg().surface; ground = sf ? (x, y) => sf.elevationAt(x, y, 1e-6) : null; } return { kind: 'alignment', al, profile: prof, ground }; };
    for (const a of s.alignments || []) out.push({ id: 'a:' + a.id, label: t('sp.src.alignment', { name: a.name || a.id }), get: () => { const al = p.alignment(a); return al?.ok ? core.alignmentPath(al) : []; }, vert: alignVert(a) });
    for (const f of s.features || []) if (!/^Swept path/.test(f.name || '')) out.push({ id: 'f:' + f.id, label: t('sp.src.line', { name: f.name || f.id }), get: () => (f.closed ? [...f.pts, { x: f.pts[0].x, y: f.pts[0].y }] : f.pts), vert: () => ({ kind: 'line', pts: f.closed ? [...f.pts, f.pts[0]] : f.pts }) });
    return out;
  };
  const flatLine = (pts, closed) => feat.flatten({ pts, closed }, { tol: 0.01 }).map((q) => ({ x: q.x, y: q.y }));
  const obstacleSources = () => {
    const s = P()?.state; if (!s) return [];
    return [...(s.features || []).filter((f) => !/^Swept path/.test(f.name || '')).map((f) => ({ id: 'f:' + f.id, name: f.name || f.id, pts: flatLine(f.pts, f.closed), closed: !!f.closed })),
      ...(s.parcels || []).filter((x) => Array.isArray(x.pts) && x.pts.length >= 3).map((x) => ({ id: 'p:' + x.id, name: x.name || x.id, pts: x.pts.map((q) => ({ x: q.x, y: q.y })), closed: true }))];
  };
  const pathSel = el('select', {}), modeSel = select([['forward', t('sp.forward')], ['reverse', t('sp.reverse')]], 'forward');
  const syncUnits = () => {
    if (unitsSeen === U()) return; unitsSeen = U(); const m = U() === 'm';
    for (const [inp, ft, mm] of [[rb.r, 80, 25], [rb.w, 22, 7], [rb.ap, 5, 1.5], [rb.lw, 26, 8], [pk.bw, 9, 2.5], [pk.bl, 18, 5], [pk.aisle, 24, 6]]) inp.value = String(m ? mm : ft);
    lastRb = null; lastPk = null;
  };
  const refreshSources = () => { const cur = pathSel.value; pathSel.replaceChildren(...pathSources().map((s) => el('option', { value: s.id }, s.label))); if (cur) pathSel.value = cur; };

  // ---------------- run
  const runOut = el('div'), range = el('input', { type: 'range', min: 0, max: 0, value: 0, hidden: true });
  const pic = el('div');
  const showPic = () => {
    if (!ctx.last) return;
    pic.replaceChildren(runPicture(ctx.last.res, { path: ctx.last.path, obstacles: ctx.last.obstacles || [], conflicts: ctx.last.clear?.conflicts || [], index: Number(range.value) }));
  };
  range.oninput = () => { ctx.planIndex = Number(range.value); showPic(); window.civilcraft?.mounts?.redraw(); };   // 0.12 SW.4: the body on the plan follows the slider
  const doRun = () => {
    const v = vehicle(); const src = pathSources().find((x) => x.id === pathSel.value);
    if (!v || !src) return say(t('sp.err.nopath'));
    let path = src.get(); if (path.length < 2) return say(t('sp.err.nopath'));
    const railPath = v.kind === 'rail' ? SP.flattenBulge(path, 0.01) : path;
    const res = SP.run(v, v.kind === 'rail' ? railPath : path, { units: U(), mode: modeSel.value });
    if (!res.ok) return say(res.error || t('sp.err.other'));
    ctx.last = { v, res, path: SP.flattenBulge(path, 0.05), units: U(), mode: modeSel.value, obstacles: null, clear: null, srcId: src.id };
    try { const elev = elevationOf(src.vert ? src.vert() : null); ctx.last.elev = elev; ctx.last.carry = carry(res.frames, elev); } catch { /* heights are a courtesy: the run stands without them */ }
    range.max = String(res.frames.length - 1); range.value = '0'; range.hidden = false;
    renderRun(); say(t('sp.run.done', { n: res.frames.length }));
  };
  const renderRun = () => {
    const { v, res } = ctx.last, s = SP.summary(res, ctx.last.clear, { vehicle: v, units: U(), margin: ctx.last.margin || 0 });
    runOut.replaceChildren(
      !v.verified ? el('p', { className: 'sp-warn' }, t('sp.placeholder') + (v.uncited?.length ? ' ' + t('sp.uncited', { list: v.uncited.join(', ') }) : '')) : '',
      table([t('sp.item'), t('sp.value')], [
        { cells: [t('sp.r.length'), `${fx(s.length)} ${u()}`] },
        ...(ctx.last.carry ? [{ cells: [t('sp.r.start'), `${fx(ctx.last.carry.start)} ${u()}`] }, { cells: [t('sp.r.end'), `${fx(ctx.last.carry.end)} ${u()}`] }, { cells: [t('sp.r.grade'), `${fx(ctx.last.carry.maxGrade * 100, 2)} %`] }] : []),
        { cells: [t('sp.r.steer'), s.maxSteer == null ? '–' : `${fx(s.maxSteer, 1)}° / ${fx(s.steerLimit, 0)}°`] },
        ...(s.maxArticulation != null ? [{ cells: [t('sp.r.art'), `${fx(s.maxArticulation, 1)}° / ${fx(s.articulationLimit, 0)}°`] }] : []),
        ...(s.swath != null ? [{ cells: [t('sp.r.swath'), `${fx(s.swath)} ${u()}`] }] : []),
        ...(res.swing ? [{ cells: [t('sp.r.swing'), `${fx(res.swing.middle)} ${u()}`] }] : []),
        ...s.problems.map((p) => ({ cls: 'bad', cells: [t('sp.prob.' + p.kind), `${fx(p.value, 1)} > ${fx(p.limit, 1)} @ ${fx(p.s)} ${u()}`] })),
      ]),
      el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', onclick: stampRun }, t('sp.stamp')),
        el('button', { type: 'button', className: 'btn-line', onclick: () => download('swept-path-report.csv', SP.csv(s)) }, t('sp.csv')),
        el('button', { type: 'button', className: 'btn-line', onclick: () => reportPdf(s) }, t('sp.pdf')),
        el('button', { type: 'button', className: 'btn-line', onclick: exportDxf }, t('sp.dxf'))));
    ctx.planIndex = Number(range.value) || 0; showPic(); window.civilcraft?.mounts?.redraw();
  };

  // the report page: Markdown from the engine, flowed to a PDF by the shared report kit (one text kit, loaded when asked for)
  async function reportPdf(s) {
    try {
      const [{ parseMarkdown }, { docPdf }] = await Promise.all([import('./report/md-blocks.js'), import('./report/doc-pdf.js')]);
      const r = docPdf(parseMarkdown(SP.markdown(s, { title: t('sp.pdf.title') })), { title: t('sp.pdf.title'), paper: 'a4', footer: ctx.last?.v?.name || '' });
      const url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' }));
      const a = el('a', { href: url, download: 'swept-path-report.pdf' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) { say(String(err && err.message || err)); }
  }
  // exchange (SW.8): the run on named layers as DXF; DWG comes from CivilCraft's own writer after Draw into the project
  function exportDxf() {
    if (!ctx.last) return say(t('sp.err.norun'));
    const plan = SP.layerPlan(ctx.last.res, { clear: ctx.last.clear });
    const r = writeDxf({ units: U() === 'm' ? 'm' : 'ft', layers: plan.layers, entities: plan.items.map((x) => ({ type: 'poly', layer: x.layer, pts: x.pts, closed: x.closed, elev: 0 })) });
    download('swept-path.dxf', r.text, 'application/dxf'); say(t('sp.dxf.done', { n: plan.items.length }));
  }
  // ---------------- stamp: plain feature lines (use "off"), one undo step
  function stamp(lines, label, zOf = null) {   // zOf(point) → the run's height there (vertical carry), else level at 0 as before
    const p = P(); if (!p || !lines.length) return 0;
    const zz = (q) => { const z = zOf ? zOf(q) : null; return Number.isFinite(z) ? z : 0; };
    const made = lines.slice(0, MAX_STAMP).map((l) => feat.cleanFeature({ name: t('sp.stamp.name', { name: l.name }), pts: l.pts.map((q) => ({ x: q.x, y: q.y, z: zz(q) })), closed: !!l.closed, use: 'off' }, U())).filter(Boolean);
    const ids = made.map(() => p.nextId('f'));
    p.change(label, (s) => { s.features = s.features || []; made.forEach((f, i) => s.features.push({ ...f, id: ids[i] })); });
    return made.length;
  }
  function runLines(L) {
    const { v, res } = L, lines = [];
    if (res.envelope?.loops) res.envelope.loops.forEach((lp, i) => lp.length >= 3 && lines.push({ name: t('sp.stamp.envelope', { vehicle: v.name, n: i + 1 }), pts: lp, closed: true }));
    const want = v.kind === 'road' ? (n) => /^wheel-(1|2)$/.test(n) || n === 'wheel-' + (res.traces.length - 1) || n === 'wheel-' + res.traces.length : (n) => !/^gear-|^bogie-/.test(n);
    for (const tr of res.traces) if (want(tr.name) && tr.pts.length >= 2) lines.push({ name: `${v.name} ${tr.name}`, pts: thin(tr.pts) });
    for (const i of [0, res.frames.length - 1]) for (const [j, B] of res.frames[i].bodies.entries()) lines.push({ name: `${v.name} ${i === 0 ? 'start' : 'end'} ${j + 1}`, pts: B, closed: true });
    return lines;
  }
  function stampRun() { if (!ctx.last) return say(t('sp.err.norun')); const L = ctx.last, n = stamp(runLines(L), t('sp.undo.run'), L.elev ? zAtPoint(L.path, L.elev) : null); say(t('sp.stamped', { n })); }

  const run = fold(t('sp.sec.run'), field(t('sp.path'), pathSel), field(t('sp.mode'), modeSel), el('p', { className: 'sp-note' }, t('sp.run.help')), el('p', { className: 'sp-note' }, t('sp.vert.note')),
    el('button', { type: 'button', className: 'btn-line', onclick: () => { refreshSources(); doRun(); } }, t('sp.run')), pic, range, runOut);

  // ---------------- drive with the cursor (0.12 SW.4): the pointer steers on the plan (civilcraft.mounts.drive); the run lands in the table above like any other
  const adopt = ({ res, path, mode }) => {
    const v = vehicle();
    ctx.last = { v, res, path: SP.flattenBulge(path, 0.05), units: U(), mode, obstacles: null, clear: null, srcId: null };
    range.max = String(res.frames.length - 1); range.value = '0'; range.hidden = false;
    renderRun(); say(t('sp.drive.done', { n: res.frames.length }));
  };
  // the junction hook (junction-turn.js) puts its worst turn here, like any other run
  ctx.vehicle = vehicle;
  ctx.adoptRun = (last) => { ctx.last = last; range.max = String(last.res.frames.length - 1); range.value = '0'; range.hidden = false; renderRun(); };
  const drv = mountDrive(ctx, { vehicle, units: U, mode: () => modeSel.value, adopt, say });
  ctx.drive = drv;
  const onPlan = el('input', { type: 'checkbox', checked: true, dataset: { spOnplan: '' } });
  onPlan.onchange = () => { ctx.showOnPlan = onPlan.checked; window.civilcraft?.mounts?.redraw(); };
  const driveFold = fold(t('sp.sec.drive'), el('p', { className: 'sp-note' }, t('sp.drive.help')),
    el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', dataset: { spDrive: '' }, onclick: () => drv.start() }, t('sp.drive.start')),
      el('button', { type: 'button', className: 'btn-line', dataset: { spDriveEnd: '' }, onclick: () => drv.finish() }, t('sp.drive.finish'))),
    el('label', { className: 'sp-row' }, onPlan, ' ' + t('sp.onplan')));


  // ---------------- fit between two poses (0.13 SW.3): a forward / reverse sequence from the start pose to the end pose, through the one solver
  const fitIn = (dx, dy, dh) => ({ x: numInput(dx), y: numInput(dy), h: numInput(dh) });
  const fa = fitIn(0, 0, 0), fb = fitIn(30, 10, 0), fitOut = el('div');
  const doFit = () => {
    const v = vehicle(); if (!v) return say(t('sp.err.nopath'));
    if (v.kind === 'rail') return say(t('sp.fit.roadonly'));
    const num = (i) => ({ x: Number(i.x.value), y: Number(i.y.value), heading: Number(i.h.value) });
    const res = SP.fit(v, num(fa), num(fb), { units: U() });
    if (!res.ok) { fitOut.replaceChildren(el('p', { className: 'sp-warn' }, res.error || t('sp.err.other'))); return say(res.error || t('sp.err.other')); }
    ctx.last = { v, res, path: res.path.length >= 2 ? res.path : [num(fa), num(fb)], units: U(), mode: 'forward', obstacles: null, clear: null, srcId: null, fit: true };
    range.max = String(res.frames.length - 1); range.value = '0'; range.hidden = false;
    renderRun();
    const rows = res.legs.map((l, i) => ({ cells: [String(i + 1), l.gear > 0 ? t('sp.fit.fwd') : t('sp.fit.rev'), `${fx(l.length)} ${u()}`] }));
    fitOut.replaceChildren(el('p', { className: res.error.position < 0.05 * res.rho ? '' : 'sp-warn', dataset: { spFitDone: '' } }, res.legs.length ? t('sp.fit.done', { n: res.legs.length, cusps: res.cusps, len: fx(res.length), u: u(), pos: fx(res.error.position, 3), head: fx(res.error.heading, 2) }) : t('sp.fit.same')),
      rows.length ? table([t('sp.fit.leg'), t('sp.fit.gear'), t('sp.fit.length')], rows) : '', el('p', { className: 'sp-note' }, t('sp.fit.nolimits')));
    say(t('sp.run.done', { n: res.frames.length }));
  };
  const fitFold = fold(t('sp.sec.fit'), el('p', { className: 'sp-note' }, t('sp.fit.help')),
    el('p', {}, el('b', {}, t('sp.fit.from'))), el('div', { className: 'sp-row' }, field(t('sp.fit.x'), fa.x), field(t('sp.fit.y'), fa.y), field(t('sp.fit.heading'), fa.h)),
    el('p', {}, el('b', {}, t('sp.fit.to'))), el('div', { className: 'sp-row' }, field(t('sp.fit.x'), fb.x), field(t('sp.fit.y'), fb.y), field(t('sp.fit.heading'), fb.h)),
    el('button', { type: 'button', className: 'btn-line', dataset: { spFit: '' }, onclick: doFit }, t('sp.fit.go')), fitOut);

  // ---------------- clearance → Problems
  const margin = numInput(0.3, { min: 0 }), obsBox = el('div'), clrOut = el('div');
  let obsList = [];
  const refreshObs = () => { obsList = obstacleSources(); obsBox.replaceChildren(...obsList.map((o, i) => el('label', { className: 'sp-row' }, el('input', { type: 'checkbox', value: String(i), checked: true }), ' ' + o.name))); if (!obsList.length) obsBox.textContent = t('sp.obs.none'); };
  const doClear = () => {
    if (!ctx.last) return say(t('sp.err.norun'));
    const picked = [...obsBox.querySelectorAll('input:checked')].map((i) => obsList[Number(i.value)]).filter((o) => o.id !== ctx.last.srcId);   // the path itself is never an obstacle
    const m = Number(margin.value) || 0;
    const c = SP.check(ctx.last.res, picked, { margin: m });
    ctx.last.obstacles = picked; ctx.last.clear = c; ctx.last.margin = m;
    const list = [...c.conflicts.map((x) => ({ code: 'swept.conflict', part: 'conflict:' + x.id, severity: 'warning', msg: { key: 'sp.issue.conflict', vars: { name: x.name, s: fx(x.s), u: u(), d: fx(x.distance), v: ctx.last.v.name } }, text: t('sp.issue.conflict', { name: x.name, s: fx(x.s), u: u(), d: fx(x.distance), v: ctx.last.v.name }), about: [], ...(x.at ? { where: { space: '2d', at: [x.at.x, x.at.y] } } : {}) })),
      ...ctx.last.res.problems.map((p) => ({ code: 'swept.' + p.kind, part: 'run:' + p.kind, severity: 'warning', msg: { key: 'sp.issue.' + p.kind, vars: { v: ctx.last.v.name, value: fx(p.value, 1), limit: fx(p.limit, 1) } }, text: t('sp.issue.' + p.kind, { v: ctx.last.v.name, value: fx(p.value, 1), limit: fx(p.limit, 1) }), about: [], ...(SP.positionAt(ctx.last.res, p.s) ? { where: { space: '2d', at: [SP.positionAt(ctx.last.res, p.s).x, SP.positionAt(ctx.last.res, p.s).y] } } : {}) }))];
    try { ctx.problemsSource.set(list); } catch { /* a build without Problems */ }
    clrOut.replaceChildren(el('p', { className: c.ok ? '' : 'sp-warn' }, c.ok ? t('sp.clr.ok', { n: picked.length }) : t('sp.clr.hit', { n: c.conflicts.length })),
      table([t('sp.obstacle'), t('sp.at'), t('sp.dist')], [...c.conflicts.map((x) => ({ cls: 'bad', cells: [x.name, `${fx(x.s)} ${u()}`, fx(x.distance)] })), ...c.clear.map((x) => ({ cells: [x.name, '–', x.closest == null ? t('sp.far') : fx(x.closest)] }))]));
    renderRun();
  };
  const clearance = fold(t('sp.sec.clearance'), el('p', { className: 'sp-note' }, t('sp.clr.help')), obsBox, field(t('sp.margin', { u: u() }), margin),
    el('button', { type: 'button', className: 'btn-line', onclick: () => { syncUnits(); refreshObs(); } }, t('sp.refresh')), ' ', el('button', { type: 'button', className: 'btn-line', onclick: doClear }, t('sp.check')), clrOut);

  // ---------------- taxiway edges, tug, platform (0.13 SW.7): lib/ground.js
  const gr = { tesm: numInput('', { min: 0 }), bar: numInput(U() === 'm' ? 4 : 13, { min: 0.1 }), tl: numInput(U() === 'm' ? 3 : 10, { min: 0.1 }), tw: numInput(U() === 'm' ? 2 : 6.5, { min: 0.1 }), lim: numInput('', { min: 1, max: 90 }) };
  const grOut = el('div');
  const ticked = () => [...obsBox.querySelectorAll('input:checked')].map((i) => obsList[Number(i.value)]).filter(Boolean);
  const grEdges = () => {
    const l = ctx.last; if (!l || l.res.kind !== 'aircraft') return grOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.gr.noaircraft')));
    if (!obsList.length) refreshObs();
    const edges = ticked().filter((o) => o.id !== l.srcId); if (!edges.length) return grOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.gr.noedges')));
    const m = SP.edgeMargins(l.res, l.v, edges, { units: U(), tesm: gr.tesm.value === '' ? null : Number(gr.tesm.value) });
    const un = u(), std = m.standard;
    grOut.replaceChildren(
      el('p', { className: 'sp-note', dataset: { spGround: '' } }, std ? t('sp.gr.tdg', { tdg: std.tdg, w: fx(U() === 'ft' ? std.width : std.width, 1), t: fx(std.tesm, 1), sh: fx(std.shoulder, 1), u: un }) : t('sp.gr.notdg')),
      el('p', { className: m.tesm == null ? 'sp-note' : m.ok ? '' : 'sp-warn' }, m.tesm == null ? t('sp.gr.tesm.none') : m.ok ? t('sp.gr.tesm.ok', { t: fx(m.tesm, 1), u: un }) : t('sp.gr.tesm.bad', { t: fx(m.tesm, 1), u: un, n: m.edges.filter((e) => e.short != null).length })),
      table([t('sp.gr.edge'), t('sp.gr.closest'), t('sp.gr.at'), t('sp.gr.short')], m.edges.map((e) => ({ cls: e.short != null ? 'bad' : '', cells: [e.name, `${fx(e.closest, 2)} ${un}`, `${fx(e.s)} ${un}`, e.short == null ? '–' : `${fx(e.short)} ${un}`] }))),
      std ? el('p', { className: 'sp-note' }, t('sp.gr.source', { doc: std.source.document, url: std.source.url })) : '');
  };
  const grTug = () => {
    const l = ctx.last; if (!l || l.res.kind !== 'aircraft') return grOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.gr.noaircraft')));
    const r = SP.addTug(l.res, l.v, { bar: Number(gr.bar.value), length: Number(gr.tl.value), width: Number(gr.tw.value), limit: gr.lim.value === '' ? null : Number(gr.lim.value), units: U() });
    if (!r.ok) return say(r.error);
    ctx.last = { ...l, res: r.result }; renderRun();
    grOut.replaceChildren(el('p', { className: r.over == null ? '' : 'sp-warn', dataset: { spTug: '' } }, t('sp.gr.tug.done', { a: fx(r.maxAngle, 1) }) + (r.over == null ? '' : t('sp.gr.tug.over', { l: fx(Number(gr.lim.value), 0), s: fx(r.over), u: u() }))), el('p', { className: 'sp-note' }, t('sp.gr.tug.note')));
  };
  const grPlatform = () => {
    const l = ctx.last; if (!l || l.res.kind !== 'rail') return grOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.gr.norail')));
    if (!obsList.length) refreshObs();
    const pl = ticked().filter((o) => o.id !== l.srcId)[0]; if (!pl) return grOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.gr.noedges')));
    const g = SP.platformGap(l.res, pl.pts); if (!g.ok) return say(g.error);
    grOut.replaceChildren(el('p', { dataset: { spGap: '' } }, t('sp.gr.gap', { name: pl.name, min: fx(g.min, 2), max: fx(g.max, 2), smin: fx(g.at.min), smax: fx(g.at.max), u: u() })));
  };
  const groundFold = fold(t('sp.sec.ground'), el('p', { className: 'sp-note' }, t('sp.gr.help')), field(t('sp.gr.tesm', { u: u() }), gr.tesm),
    el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', dataset: { spGroundGo: '' }, onclick: grEdges }, t('sp.gr.edges')), el('button', { type: 'button', className: 'btn-line', dataset: { spPlatformGo: '' }, onclick: grPlatform }, t('sp.gr.platform'))),
    el('h4', {}, t('sp.gr.tug')), el('div', { className: 'sp-row' }, field(t('sp.gr.bar', { u: u() }), gr.bar), field(t('sp.gr.tuglen', { u: u() }), gr.tl), field(t('sp.gr.tugw', { u: u() }), gr.tw)), field(t('sp.gr.limit'), gr.lim),
    el('button', { type: 'button', className: 'btn-line', dataset: { spTugGo: '' }, onclick: grTug }, t('sp.gr.addtug')), grOut);

  // ---------------- roundabout
  const rb = { x: numInput(0), y: numInput(0), r: numInput(U() === 'm' ? 25 : 80, { min: 1 }), w: numInput(U() === 'm' ? 7 : 22, { min: 0.1 }), ap: numInput(U() === 'm' ? 1.5 : 5, { min: 0 }),
    legs: el('input', { type: 'text', value: '0, 90, 180, 270' }), lw: numInput(U() === 'm' ? 8 : 26, { min: 0.1 }), drive: select([['right', t('sp.right')], ['left', t('sp.left')]], 'right') };
  const rbOut = el('div'); let lastRb = null;
  let unitsSeen = U();   // the sizes below are typed in the project's units: when the units change, they follow (a person's own edits after that stay)
  const rbArgs = () => ({ centre: { x: Number(rb.x.value), y: Number(rb.y.value) }, radius: Number(rb.r.value), width: Number(rb.w.value), apron: Number(rb.ap.value) || 0, drive: rb.drive.value,
    legs: rb.legs.value.split(/[,;\s]+/).filter(Boolean).map((a) => ({ angle: Number(a), width: Number(rb.lw.value) })).filter((l) => Number.isFinite(l.angle)) });
  const rbMake = () => { syncUnits(); const r = SP.roundabout(rbArgs()); if (!r.ok) { say(r.error); return null; } lastRb = r; return r; };
  const rbDraw = () => { const r = rbMake(); if (!r) return; const lines = [{ name: t('sp.stamp.rb_outer'), pts: r.outer, closed: true }, { name: t('sp.stamp.rb_island'), pts: r.island, closed: true }, ...(r.apron ? [{ name: t('sp.stamp.rb_apron'), pts: r.apron, closed: true }] : []),
    ...r.legs.flatMap((l) => l.edges.map((e, i) => ({ name: t('sp.stamp.rb_edge', { angle: l.angle, n: i + 1 }), pts: e })))]; say(t('sp.stamped', { n: stamp(lines, t('sp.undo.roundabout')) })); };
  const rbRun = async () => {
    const v = vehicle(); const r = lastRb || rbMake(); if (!r || !v) return;
    if (v.kind !== 'road') return say(t('sp.err.roadonly'));
    const obstacles = [{ id: 'island', name: t('sp.island'), pts: r.island, closed: true }, ...r.legs.flatMap((l) => l.edges.map((e, i) => ({ id: `leg${l.index}-${i}`, /* i18n-ignore: an id */ name: t('sp.stamp.rb_leg', { angle: l.angle }), pts: e })))];
    const rows = [];
    for (const mv of r.movements) {
      const res = SP.run(v, mv.path, { units: U(), envelope: false });
      const c = res.ok ? SP.check(res, obstacles.filter((o) => o.id === 'island'), { margin: 0 }) : null;
      rows.push({ cls: !res.ok || res.problems.length || (c && !c.ok) ? 'bad' : '', cells: [`${mv.from + 1} → ${mv.to + 1}${mv.uturn ? ' (U)' : ''}`, res.ok ? fx(res.maxSteer, 1) + '°' : '–', res.problems.length ? res.problems.map((p) => t('sp.prob.' + p.kind)).join(', ') : t('sp.none'), c && !c.ok ? t('sp.island.hit') : t('sp.none'), Number.isFinite(mv.minRadius) ? fx(mv.minRadius, 1) + ' ' + u() : '–'] });
      await new Promise((rs) => setTimeout(rs, 0));
    }
    rbOut.replaceChildren(el('p', { className: 'sp-note' }, t('sp.rb.note')), table([t('sp.movement'), t('sp.r.steer'), t('sp.problems'), t('sp.island'), t('sp.rb.tight')], rows));
  };
  // SW.6 (0.13): radii and sight distance of the through movements against the FHWA guide (lib/standards.js: every figure with its page)
  const sd = { lanes: select([['single', t('sp.std.single')], ['double', t('sp.std.double')]], 'single'), cat: select([['', t('sp.std.none')], ...['mini', 'urban-compact', 'urban-single', 'urban-double', 'rural-single', 'rural-double'].map((k) => [k, t('sp.std.cat.' + k)])], ''), speed: numInput(30, { min: 5 }) };
  const sdOut = el('div');
  const stdRun = () => {
    const r = lastRb || rbMake(); if (!r) return;
    const a = rbArgs(), un = u(), toM = un === 'ft' ? 0.3048 : 1;
    const through = r.legs.map((l) => { const mv = r.movements.filter((m) => m.from === l.index && !m.uturn).map((m) => ({ m, swing: Math.abs((((r.legs.find((x) => x.index === m.to).angle - l.angle) % 360) + 360) % 360 - 180) })).sort((x, y) => x.swing - y.swing)[0]; return mv && mv.m; }).filter(Boolean);
    if (!through.length) { sdOut.replaceChildren(el('p', { className: 'sp-warn' }, t('sp.std.nothrough'))); return; }
    const islandR = Math.hypot(r.island[0].x - a.centre.x, r.island[0].y - a.centre.y), ssdM = SP.stoppingSightDistance(Number(sd.speed.value) || 30).distance, ssd = ssdM / toM;
    const island = [{ id: 'island', name: t('sp.island'), pts: r.island, closed: true }];
    const lvl = { ok: 0, note: 1, unknown: 2, warn: 3 };
    const rows = through.map((mv) => {
      const R = SP.pathRadii(mv.path, a.centre, a.radius), fmt = (v) => (v == null ? '–' : Number.isFinite(v) ? fx(v, 1) + ' ' + un : '∞');
      const chk = SP.entryChecks({ r1: Number.isFinite(R.r1) ? R.r1 : null, r2: Number.isFinite(R.r2) ? R.r2 : null, r3: Number.isFinite(R.r3) ? R.r3 : null, islandRadius: islandR, diameter: 2 * a.radius, lanes: sd.lanes.value, category: sd.cat.value || null, units: un });
      const sight = SP.sightAlong(mv.path, ssd, island);
      const worst = Math.max(0, ...chk.findings.map((f) => lvl[f.level]), sight.ok ? 0 : 3);
      const lines = chk.findings.filter((f) => f.level !== 'ok').map((f) => `${t('sp.std.f.' + f.code)}: ${t('sp.std.level.' + f.level)} (${t('sp.std.page', { section: f.source.section, page: f.source.page })})`);
      lines.push(sight.ok ? t('sp.std.sight.ok') : t('sp.std.sight.blocked', { s: fx(sight.shortest.s), d: fx(sight.shortest.distance), u: un }));
      return { cls: worst >= 3 ? 'bad' : '', cells: [`${mv.from + 1} → ${mv.to + 1}`, fmt(R.r1), fmt(R.r2), fmt(R.r3), el('span', {}, ...lines.flatMap((x, i) => (i ? [el('br'), x] : [x])))] };
    });
    sdOut.replaceChildren(el('p', { className: 'sp-note', dataset: { spStd: '' } }, t('sp.std.ssd', { speed: fx(Number(sd.speed.value) || 30, 0), d: fx(ssd, 1), u: un })), table([t('sp.std.movement'), t('sp.std.r1'), t('sp.std.r2'), t('sp.std.r3'), t('sp.std.result')], rows),
      el('p', { className: 'sp-note' }, `${SP.STANDARD_SOURCE.document}, ${SP.STANDARD_SOURCE.url}`));
  };
  const stdFold = el('div', {}, el('h4', {}, t('sp.std.heading')), el('p', { className: 'sp-note' }, t('sp.std.help')), el('div', { className: 'sp-row' }, field(t('sp.std.lanes'), sd.lanes), field(t('sp.std.category'), sd.cat), field(t('sp.std.speed'), sd.speed)),
    el('button', { type: 'button', className: 'btn-line', dataset: { spStdGo: '' }, onclick: stdRun }, t('sp.std.go')), sdOut);
  const roundabout = fold(t('sp.sec.roundabout'), el('p', { className: 'sp-note' }, t('sp.rb.help')),
    el('div', { className: 'sp-row' }, field('x', rb.x), field('y', rb.y)), field(t('sp.rb.radius', { u: u() }), rb.r), field(t('sp.rb.lane', { u: u() }), rb.w), field(t('sp.rb.apron', { u: u() }), rb.ap),
    field(t('sp.rb.legs'), rb.legs), field(t('sp.rb.legw', { u: u() }), rb.lw), field(t('sp.rb.drive'), rb.drive),
    el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', onclick: rbDraw }, t('sp.draw')), el('button', { type: 'button', className: 'btn-line', onclick: rbRun }, t('sp.rb.run'))), rbOut, stdFold);

  // ---------------- parking
  const pk = { src: el('select', {}), ang: numInput(0), bw: numInput(U() === 'm' ? 2.5 : 9, { min: 0.1 }), bl: numInput(U() === 'm' ? 5 : 18, { min: 0.1 }), aisle: numInput(U() === 'm' ? 6 : 24, { min: 0.1 }), loaded: select([['2', t('sp.pk.double')], ['1', t('sp.pk.single')]], '2'), ba: numInput(90, { min: 30, max: 90 }) };
  const pkOut = el('div'); let lastPk = null;
  const closedLines = () => (P()?.state?.features || []).filter((f) => f.closed && !/^Swept path/.test(f.name || ''));
  const refreshPk = () => pk.src.replaceChildren(...closedLines().map((f) => el('option', { value: f.id }, f.name || f.id)));
  const pkMake = () => {
    syncUnits();
    const f = closedLines().find((x) => x.id === pk.src.value); if (!f) { say(t('sp.err.noboundary')); return null; }
    const r = SP.parking({ boundary: flatLine(f.pts, true), angle: Number(pk.ang.value) || 0, bay: { width: Number(pk.bw.value), length: Number(pk.bl.value) }, aisle: Number(pk.aisle.value), loaded: Number(pk.loaded.value), bayAngle: Number(pk.ba.value) || 90 });
    if (!r.ok) { say(r.error); return null; } lastPk = r; return r;
  };
  const pkDraw = () => { const r = pkMake(); if (!r) return; const lines = r.bays.slice(0, MAX_STAMP).map((b, i) => ({ name: 'bay ' + (i + 1), pts: b.poly, closed: true }));
    pkOut.replaceChildren(el('p', {}, t('sp.pk.count', { n: r.count, rows: r.rows })), r.count > MAX_STAMP ? el('p', { className: 'sp-warn' }, t('sp.pk.cap', { n: MAX_STAMP })) : ''); say(t('sp.stamped', { n: stamp(lines, t('sp.undo.parking')) })); };
  const pkCheck = () => {
    const v = vehicle(); const r = lastPk || pkMake(); if (!r || !v) return; if (v.kind !== 'road') return say(t('sp.err.roadonly'));
    const w = SP.worstBay(r); if (!w) return say(t('sp.pk.nobays'));
    const th = (r.angle || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), to = (p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c }), back = (p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const bl = Number(pk.bl.value), M = to(w.mouth), A = to(w.axis);
    // in the lot's own frame: along the aisle's middle, then in along the stall's own axis (the front axle ends two thirds of the way in; 0.12 square stalls are the 90 degree case); smoothed, then turned back
    const ayMid = M.y + (w.side === 'near' ? 1 : -1) * Number(pk.aisle.value) / 2, tt = (M.y - ayMid) / A.y, P2 = { x: M.x - A.x * tt, y: ayMid };
    const path = SP.chaikinPath([{ x: P2.x - 3 * bl, y: ayMid }, P2, { x: M.x + A.x * bl * 0.65, y: M.y + A.y * bl * 0.65 }], 4).map(back);
    const near = r.bays.filter((b) => b !== w && Math.hypot(b.centre.x - w.centre.x, b.centre.y - w.centre.y) < 4 * Math.max(Number(pk.bw.value), bl)).map((b, i) => ({ id: 'bay' + i, name: 'bay', pts: b.poly, closed: true }));
    const res = SP.run(v, path, { units: U(), envelope: false });
    if (!res.ok) return say(res.error);
    const cl = SP.check(res, near, { margin: 0.2 });
    ctx.last = { v, res, path, units: U(), mode: 'forward', obstacles: near, clear: cl, margin: 0.2 };
    range.max = String(res.frames.length - 1); range.value = '0'; range.hidden = false; renderRun();
    pkOut.replaceChildren(el('p', { className: cl.ok && !res.problems.length ? '' : 'sp-warn' }, cl.ok && !res.problems.length ? t('sp.pk.fine') : t('sp.pk.trouble', { n: cl.conflicts.length, p: res.problems.length })), el('p', { className: 'sp-note' }, t('sp.pk.note')));
  };
  const parking = fold(t('sp.sec.parking'), el('p', { className: 'sp-note' }, t('sp.pk.help')), field(t('sp.pk.boundary'), pk.src), field(t('sp.pk.angle'), pk.ang),
    field(t('sp.pk.bw', { u: u() }), pk.bw), field(t('sp.pk.bl', { u: u() }), pk.bl), field(t('sp.pk.aisle', { u: u() }), pk.aisle), field(t('sp.pk.loaded'), pk.loaded), field(t('sp.pk.bayangle'), pk.ba),
    el('div', { className: 'sp-row' }, el('button', { type: 'button', className: 'btn-line', onclick: () => { syncUnits(); refreshPk(); } }, t('sp.refresh')), el('button', { type: 'button', className: 'btn-line', onclick: pkDraw }, t('sp.pk.lay')),
      el('button', { type: 'button', className: 'btn-line', onclick: pkCheck }, t('sp.pk.check'))), pkOut);

  // ---------------- notes
  const notes = fold(t('sp.sec.notes'), el('p', { className: 'sp-note' }, t('sp.numbers')), el('p', { className: 'sp-note' }, t('sp.privacy')), ctx.packProblems.length ? el('p', { className: 'sp-warn' }, ctx.packProblems.join('; ')) : '');

  root.append(status, vehicles, run, driveFold, fitFold, groundFold, clearance, roundabout, parking, notes);
  fillVeh(); refreshSources(); refreshObs(); refreshPk();
  // the tests and the lab pass drive the panel through this
  ctx.ui = { drive: drv, fit: doFit, fa, fb, fitOut, syncUnits, run: doRun, clear: doClear, stamp: stampRun, rbDraw, rbRun, pkDraw, pkCheck, vehSel, pathSel, modeSel, margin, rb, pk, status, range, refresh: () => { syncUnits(); refreshSources(); refreshObs(); refreshPk(); }, fillVeh };
}

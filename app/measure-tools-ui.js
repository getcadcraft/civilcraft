/* SPDX-License-Identifier: Apache-2.0 */
/**
 * measure-tools-ui.js — the plan's measure and label tools (0.12 SU.2032, suggestion #2032). The numbers are measure-tools.js's.
 *
 *   measure-3d    two clicks (each snaps: a survey point or a feature line gives its own elevation, else the surface's) → a small window:
 *                 horizontal and slope distance, slope H:1, grade %, elevation difference, bearing, start and end northing / easting /
 *                 elevation; Copy as text, Measure again, Add a slope label
 *   measure-sta   click any line (an alignment, feature line, breakline, pad, parcel, mass or saved section line), then points: station,
 *                 offset and elevation of each (clicks go on until Esc); Copy, Pick another line, Add a label here
 *   label-bearing  (0.15 s-2732, typed BEARINGLABEL) click straight pieces of any line (feature or drawn line, breakline, pad, parcel, mass, section line, alignment
 *                 tangent): a label with the bearing or azimuth (and the length) set along the piece, tied to it (it follows the line when it moves or is edited)
 *   label-soe · label-point · label-slope   labels kept in the project file (state.labels, one undo step each), drawn on layer C-ANNO-LABL so
 *                 they reach the PDF, DXF and DWG; clicks go on until Esc
 *   labels        the Labels window: what new labels show (northing, easting, elevation), decimals, text height, the list (zoom to, switch
 *                 a value off, delete)
 *
 *   createMeasureTools(ctx) → { command(c) → handled, sceneItems(mmPerUnit), overlay(c2d, toScreen, C), refreshWindow() }
 *   ctx = { root, el, project(), units(), say, armPick(label, cb), setTool, view, zAt(x, y), refresh(), cursor(), picking() }
 */
import { t } from './i18n.js';
import { LAYERS } from './scene.js';
import { fixed, formatStation, bearing, readCommas } from './units.js';
import { saved, save } from './eg-win.js';
import * as M from './measure-tools.js';
import { angleFormat, LINE_FIELDS, CURVE_FIELDS, PRESETS, DEFAULT_CURVE_FIELDS } from './survey-tools.js';   // 0.15 s-2732
import { starOf } from './unit-prefs.js';

if (!LAYERS.some((l) => l.name === M.LAYER)) LAYERS.push({ name: M.LAYER, token: 'ink2', aci: 7, get label() { return t('mt.layer'); } });

export const CMDS = ['measure-3d', 'measure-sta', 'label-soe', 'label-point', 'label-slope', 'label-bearing', 'labels'];

export function createMeasureTools(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), U = () => (ctx.units() === 'm' ? 'm' : 'ft');
  const opts = saved('mt.labels', { n: true, e: true, z: true, soeZ: true, dec: 2, mm: 2, bmode: 'bearing', bdist: true, ball: false });
  let job = null;            // { kind, a?, ref?, name? } while a tool waits for clicks
  let shown = null;          // the last result drawn on the plan: { kind: 'm3d', m } | { kind: 'sta', ref, p, so }
  let mWin = null, lWin = null;

  const elements = () => M.linearElements(P().state, (a) => P().alignment(a));
  const resolve = (ref) => M.findElement(elements(), ref);
  const alOf = (a) => P().alignment(a);
  const pieces = () => M.straightPieces(P().state, alOf);
  const curves = () => M.curvePieces(P().state, alOf);
  let editId = null;         // the label whose fields are being edited in the Labels window
  const angleFmt = () => angleFormat(starOf('angle'));   // the project's angle unit (General › Units): degrees-minutes-seconds unless a decimal unit is starred
  const env = () => ({ units: U(), resolve, zAt: ctx.zAt, segment: (ref, seg) => M.segmentOf(P().state, ref, seg, alOf), curve: (ref, seg) => M.curveOf(P().state, ref, seg, alOf), angleFmt: angleFmt() });
  const zOf = (p) => (Number.isFinite(p.z) ? { z: p.z, src: 'snap' } : (() => { const z = ctx.zAt(p.x, p.y); return Number.isFinite(z) ? { z, src: 'surface' } : { z: null, src: null }; })());
  const labels = () => P().state.labels || [];
  const edit = (label, fn) => { P().change(label, (s) => { s.labels ||= []; fn(s.labels, s); if (!s.labels.length) delete s.labels; }); ctx.refresh(); renderLabels(); };
  const D = () => opts.dec;
  const kindName = (k) => t('mt.el.' + String(k).replace(/[A-Z]/g, (ch) => '_' + ch.toLowerCase()));   // kinds are camelCase (sectionLine), keys snake_case

  function copy(text) {
    const done = () => ctx.say(t('mt.copied'));
    const fallback = () => { const ta = el('textarea', { style: 'position:fixed;left:-9999px;top:0' }); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand('copy'); done(); } catch { ctx.say(t('mt.copy.failed')); } ta.remove(); };
    try { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch { fallback(); }
  }

  // ------------------------------------------------------------------ the small result window (not modal: the plan stays clickable)
  function win(id, titleKey, onClose, wide = false) {
    document.getElementById(id)?.remove();
    const body = el('div', { className: 'cv-dlg-body', 'data-mt-body': '' });
    const foot = el('div', { className: 'cv-dlg-foot', 'data-mt-foot': '' });
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('mt.close'), 'data-mt-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const dlg = el('dialog', { className: 'cv-dialog cv-mtdlg cv-inarea', id, 'aria-labelledby': id + '-h', 'data-mt-dialog': id, style: 'width:min(' + (wide ? 30 : 23) + 'rem,calc(100vw - 2rem));z-index:60' },   // not modal; the shell lets a person drag it by its title and remembers where
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t(titleKey)), close), body, foot));
    close.onclick = () => dlg.close();
    dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
    ctx.root.append(dlg); dlg.show();
    return { dlg, body, foot, head: dlg.querySelector('.cv-h') };
  }
  const dl = (rows) => el('dl', { className: 'cv-dl', 'data-mt-values': '' }, ...rows.flatMap(([k, v, key]) => [el('dt', {}, k), el('dd', { 'data-mt-v': key || '' }, v)]));
  const btn = (label, onclick, attr, primary = false) => el('button', { type: 'button', className: (primary ? 'btn-plot' : 'btn-line') + ' btn-sm-cc', [attr]: '', onclick }, label);
  function measureWin(titleKey) {
    if (!mWin || !mWin.dlg.isConnected) mWin = win('cv-mt-measure', titleKey, () => { mWin = null; shown = null; ctx.view.invalidate(); });
    mWin.head.textContent = t(titleKey);
    return mWin;
  }

  // ------------------------------------------------------------------ 3D measure (two points)
  function start3d() {
    job = { kind: 'm3d' };
    ctx.say(t('mt.m3d.hint'));
    ctx.armPick(t('mt.pick.a'), (p) => {
      const a = { x: p.x, y: p.y, ...zOf(p) };
      job = { kind: 'm3d', a };
      ctx.armPick(t('mt.pick.b'), (q) => {
        const b = { x: q.x, y: q.y, ...zOf(q) };
        job = null;
        const m = M.twoPoint(a, b);
        shown = { kind: 'm3d', m, src: [a.src, b.src] };
        show3d(m, [a.src, b.src]);
        ctx.view.invalidate();
      });
    });
  }
  function show3d(m, src) {
    const w = measureWin('mt.m3d.title'), d = D(), u = U(), none = t('mt.none');
    const z = (v, s) => (v === null ? none : fixed(v, d) + (s === 'snap' ? ' ' + t('mt.src.snap') : ''));
    w.body.replaceChildren(
      dl([
        [t('mt.r.h'), fixed(m.h, d) + ' ' + u, 'h'],
        [t('mt.r.slope'), m.slope === null ? none : fixed(m.slope, d) + ' ' + u, 'slope'],
        [t('mt.r.ratio'), m.ratio === null ? none : M.ratioText(m.ratio, d), 'ratio'],
        [t('mt.r.grade'), m.grade === null ? none : M.gradeText(m.grade, d), 'grade'],
        [t('mt.r.dz'), m.dz === null ? none : fixed(m.dz, d) + ' ' + u, 'dz'],
        [t('mt.r.bearing'), bearing(m.dir), 'bearing'],
      ]),
      el('table', { className: 'cv-table cv-mt-ends', 'data-mt-ends': '' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, ''), el('th', { scope: 'col', className: 'num' }, t('mt.c.n')), el('th', { scope: 'col', className: 'num' }, t('mt.c.e')), el('th', { scope: 'col', className: 'num' }, t('mt.c.z')))),
        el('tbody', {},
          el('tr', {}, el('th', { scope: 'row' }, t('mt.c.start')), el('td', { className: 'num' }, fixed(m.a.y, d)), el('td', { className: 'num' }, fixed(m.a.x, d)), el('td', { className: 'num' }, z(m.a.z, src[0]))),
          el('tr', {}, el('th', { scope: 'row' }, t('mt.c.end')), el('td', { className: 'num' }, fixed(m.b.y, d)), el('td', { className: 'num' }, fixed(m.b.x, d)), el('td', { className: 'num' }, z(m.b.z, src[1]))))),
      el('p', { className: 'cv-note' }, m.dz === null ? t('mt.m3d.noz') : t('mt.m3d.note')));
    w.foot.replaceChildren(
      btn(t('mt.copy'), () => copy(M.twoPointText(m, { units: u, dec: d })), 'data-mt-copy', true),
      btn(t('mt.again'), start3d, 'data-mt-again'),
      btn(t('mt.addslope'), () => addSlope(m, src), 'data-mt-addslope'));
    ctx.say(t('mt.m3d.done', { h: fixed(m.h, d), u, g: m.grade === null ? none : M.gradeText(m.grade, d) }));
  }

  // ------------------------------------------------------------------ station / offset / elevation
  function pickLine(kind, then) {
    job = { kind };
    ctx.say(t('mt.sta.hint'));
    ctx.armPick(t('mt.pick.line'), (p) => {
      const hit = M.nearestElement(elements(), p, 14 / ctx.view.zoom);
      if (!hit) { job = null; ctx.say(t('mt.noline')); return; }
      job = { kind, ref: hit.el.ref, name: hit.el.name || kindName(hit.el.kind), elKind: hit.el.kind };
      then();
    });
  }
  function startSta() { pickLine('sta', () => { showWaiting(job); pickStaPoint(); }); }
  // 0.13.2 #2564 (s-2564): the line is not locked to the first one picked: "Measure along" lists every line (alignments first), and a choice there moves
  // the last point to the new line (or waits for the next click on it); "Pick another line" still picks one on the plan.
  const sameRef = (a, b) => !!a && !!b && a.kind === b.kind && (a.kind === 'breakline' ? a.i === b.i && a.name === b.name : a.id === b.id);
  function lineChooser(j) {
    const sel = el('select', { className: 'cv-select', 'data-mt-line': '', 'aria-label': t('mt.sta.along') },
      ...elements().map((e) => el('option', { value: JSON.stringify(e.ref), selected: sameRef(e.ref, j.ref) }, (e.name || kindName(e.kind)) + ' (' + kindName(e.kind) + ')')));
    sel.addEventListener('change', () => { try { switchLine(JSON.parse(sel.value)); } catch { /* an option we wrote */ } });
    return el('div', { className: 'cv-row', 'data-mt-along': '' }, el('label', {}, t('mt.sta.along')), sel);
  }
  function switchLine(ref) {
    const e = resolve(ref);
    if (!e) { ctx.say(t('mt.noline')); return; }
    const j = { kind: 'sta', ref: e.ref, name: e.name || kindName(e.kind), elKind: e.kind };
    job = j;
    const so = shown?.kind === 'sta' ? M.stationOffset(e, shown.p.x, shown.p.y) : null;
    if (so) { shown = { ...shown, ref: e.ref, so }; showSta(j, shown); } else showWaiting(j);
    ctx.view.invalidate();
    pickStaPoint();
  }
  function showWaiting(j) {
    const w = measureWin('mt.sta.title');
    w.body.replaceChildren(lineChooser(j), el('p', { className: 'cv-note', 'data-mt-waiting': '' }, t('mt.sta.pt', { name: j.name })));
    w.foot.replaceChildren(btn(t('mt.sta.another'), startSta, 'data-mt-another'));
  }
  function pickStaPoint() {
    if (!job || job.kind !== 'sta') return;
    const j = job;
    ctx.say(t('mt.sta.pt', { name: j.name }));
    ctx.armPick(t('mt.pick.pt', { name: j.name }), (p) => {
      const e = resolve(j.ref), so = e ? M.stationOffset(e, p.x, p.y) : null;
      if (!so) { job = null; ctx.say(t('mt.lb.noline')); return; }
      const zz = zOf(p);
      shown = { kind: 'sta', ref: j.ref, p: { x: p.x, y: p.y, z: zz.z, snapZ: Number.isFinite(p.z) ? p.z : null }, so };
      showSta(j, shown);
      ctx.view.invalidate();
      job = j; pickStaPoint();   // the next point on the same line, until Esc
    });
  }
  function showSta(j, s) {
    const w = measureWin('mt.sta.title'), d = D(), u = U(), none = t('mt.none'), so = s.so;
    const text = () => [t('mt.copy.sta.head', { u, name: j.name }), t('mt.r.sta') + '\t' + formatStation(so.sta, u, d), t('mt.r.off') + '\t' + fixed(Math.abs(so.off), d) + ' ' + t(so.off >= 0 ? 'mt.side.r' : 'mt.side.l'),
      t('mt.r.z') + '\t' + (s.p.z === null ? none : fixed(s.p.z, d)), t('mt.c.n') + '\t' + fixed(s.p.y, d), t('mt.c.e') + '\t' + fixed(s.p.x, d)].join('\n');
    w.body.replaceChildren(
      lineChooser(j),
      dl([
        [t('mt.r.line'), j.name + ' (' + kindName(j.elKind) + ')', 'line'],
        [t('mt.r.sta'), formatStation(so.sta, u, d), 'sta'],
        [t('mt.r.off'), fixed(Math.abs(so.off), d) + ' ' + u + ' ' + t(so.off >= 0 ? 'mt.side.r' : 'mt.side.l'), 'off'],
        [t('mt.r.z'), s.p.z === null ? none : fixed(s.p.z, d) + (s.p.snapZ !== null ? ' ' + t('mt.src.snap') : ''), 'z'],
        [t('mt.c.n'), fixed(s.p.y, d), 'n'], [t('mt.c.e'), fixed(s.p.x, d), 'e'],
      ]),
      el('p', { className: 'cv-note' }, so.outside ? t('mt.sta.outside') : j.elKind === 'alignment' ? t('mt.sta.note.al') : t('mt.sta.note.line')));
    w.foot.replaceChildren(
      btn(t('mt.copy'), () => copy(text()), 'data-mt-copy', true),
      btn(t('mt.sta.another'), startSta, 'data-mt-another'),
      btn(t('mt.addlabel'), () => addSoe(j, s.p), 'data-mt-addlabel'));
    ctx.say(t('mt.sta.done', { sta: formatStation(so.sta, u, d), off: fixed(Math.abs(so.off), d), side: t(so.off >= 0 ? 'mt.side.r' : 'mt.side.l') }));
  }

  // ------------------------------------------------------------------ labels
  const base = () => ({ dec: opts.dec, mm: opts.mm });
  function addSoe(j, p) {
    const e = resolve(j.ref), so = e ? M.stationOffset(e, p.x, p.y) : null;
    if (!so) { ctx.say(t('mt.lb.noline')); return; }
    edit(t('mt.undo.add'), (L) => { L.push({ id: P().nextId('lb'), kind: 'soe', x: p.x, y: p.y, ...(Number.isFinite(p.snapZ) ? { z: p.snapZ } : {}), ref: j.ref, sta: so.sta, off: so.off, show: { n: false, e: false, z: opts.soeZ }, ...base() }); });
    ctx.say(t('mt.lb.added', { n: labels().length }));
  }
  function addSlope(m, src) {
    edit(t('mt.undo.add'), (L) => { L.push({ id: P().nextId('lb'), kind: 'slope', x: m.a.x, y: m.a.y, x2: m.b.x, y2: m.b.y, ...(src?.[0] === 'snap' && m.a.z !== null ? { z: m.a.z } : {}), ...(src?.[1] === 'snap' && m.b.z !== null ? { z2: m.b.z } : {}), show: { n: false, e: false, z: false }, ...base() }); });
    ctx.say(t('mt.lb.added', { n: labels().length }));
  }
  function startLabelSoe() {
    openLabels();
    pickLine('lsoe', function next() {
      const j = job; if (!j || j.kind !== 'lsoe') return;
      ctx.say(t('mt.lb.soe.pt', { name: j.name }));
      ctx.armPick(t('mt.pick.pt', { name: j.name }), (p) => { addSoe(j, { x: p.x, y: p.y, snapZ: Number.isFinite(p.z) ? p.z : null }); job = j; next(); });
    });
  }
  function startLabelPoint() {
    openLabels();
    job = { kind: 'lpt' };
    const next = () => {
      ctx.say(t('mt.lb.pt.hint'));
      ctx.armPick(t('mt.pick.lpt'), (p) => {
        edit(t('mt.undo.add'), (L) => { L.push({ id: P().nextId('lb'), kind: 'point', x: p.x, y: p.y, ...(Number.isFinite(p.z) ? { z: p.z } : {}), show: { n: opts.n, e: opts.e, z: opts.z }, ...base() }); });
        ctx.say(t('mt.lb.added', { n: labels().length }));
        job = { kind: 'lpt' }; next();
      });
    };
    next();
  }
  function startLabelSlope() {
    openLabels();
    const next = () => {
      job = { kind: 'lslope' };
      ctx.say(t('mt.lb.slope.hint'));
      ctx.armPick(t('mt.pick.a'), (p) => {
        const a = { x: p.x, y: p.y, ...zOf(p) };
        job = { kind: 'lslope', a };
        ctx.armPick(t('mt.pick.b'), (q) => {
          const b = { x: q.x, y: q.y, ...zOf(q) }, m = M.twoPoint(a, b);
          if (m && m.h > 1e-9) addSlope(m, [a.src, b.src]);
          next();
        });
      });
    };
    next();
  }

  // 0.15 s-2732: bearing / azimuth labels on lines
  const isCurve = (pc) => pc.delta !== undefined;
  const sameSeg = (l, pc) => l.kind === (isCurve(pc) ? 'curve' : 'bearing') && l.ref && sameRef(l.ref, pc.ref) && l.seg === pc.seg;
  /** The fields a new label of this kind starts with: what the person ticked last (kept in this browser, like the other label options), else the usual set. */
  const newFields = (kind) => (kind === 'curve' ? (opts.cfields?.length ? opts.cfields.slice() : DEFAULT_CURVE_FIELDS.slice()) : (opts.lfields?.length ? opts.lfields.slice() : null));
  function addBearing(list) {
    const have = labels(), add = list.filter((pc) => !have.some((l) => sameSeg(l, pc)));
    if (!add.length) { ctx.say(t('mt.lb.brg.dup')); return 0; }
    const mode = opts.bmode === 'azimuth' ? 'azimuth' : 'bearing';
    edit(t('mt.undo.add'), (L) => {
      for (const pc of add) {
        const id = P().nextId('lb');
        if (isCurve(pc)) L.push({ id, kind: 'curve', x: pc.a.x, y: pc.a.y, x2: pc.b.x, y2: pc.b.y, cx: pc.c.x, cy: pc.c.y, r: pc.r, turn: pc.turn, ref: pc.ref, seg: pc.seg, mode, fields: newFields('curve'), show: { n: false, e: false, z: false }, ...base() });
        else { const f = newFields('line'); L.push({ id, kind: 'bearing', x: pc.a.x, y: pc.a.y, x2: pc.b.x, y2: pc.b.y, ref: pc.ref, seg: pc.seg, mode, dist: !!opts.bdist, ...(f ? { fields: f } : {}), show: { n: false, e: false, z: false }, ...base() }); }
      }
    });
    ctx.say(t('mt.lb.brg.added', { n: add.length, total: labels().length }));
    return add.length;
  }
  function startLabelBearing() {
    openLabels();
    const next = () => {
      job = { kind: 'lbrg' };
      ctx.say(t('mt.lb.brg.hint'));
      ctx.armPick(t('mt.pick.bline'), (p) => {
        const all = [...pieces(), ...curves()], tol = 14 / ctx.view.zoom;
        const hs = M.nearestPiece(all.filter((x) => !isCurve(x)), p, tol), hc = M.nearestCurve(all.filter(isCurve), p, tol), hit = hs && hc ? (hc.d < hs.d ? hc : hs) : hs || hc;
        if (!hit) ctx.say(t('mt.lb.brg.none'));
        else addBearing(opts.ball ? all.filter((pc) => sameRef(pc.ref, hit.piece.ref)) : [hit.piece]);
        next();
      });
    };
    next();
  }

  // ------------------------------------------------------------------ the label editor: which fields show, in what order, one to a line
  const fieldsOf = (l) => (l.kind === 'curve' ? l.fields || DEFAULT_CURVE_FIELDS : l.fields || (l.dist !== false ? ['dir', 'dist'] : ['dir']));
  /** Change one label's fields (and remember them as the set for the next label of its kind: this browser). */
  function setFields(l, fields) {
    const f = fields.slice();
    if (l.kind === 'curve') opts.cfields = f; else opts.lfields = f;
    save('mt.labels', opts);
    edit(t('mt.undo.fields'), (A) => { const x = A.find((y) => y.id === l.id); if (x) { x.fields = f; if (x.kind === 'bearing') x.dist = f.includes('dist'); } });
  }
  function editorBlock(l) {
    const all = l.kind === 'curve' ? CURVE_FIELDS : LINE_FIELDS, on = fieldsOf(l).filter((f) => all.includes(f)), order = [...on, ...all.filter((f) => !on.includes(f))];
    const presets = l.kind === 'curve' ? [['common', 'mt.pre.common'], ['chord', 'mt.pre.chord'], ['all', 'mt.pre.all']] : [['bd', 'mt.pre.bd'], ['b', 'mt.pre.b']];
    const rows = order.map((f) => {
      const sel = on.includes(f), i = on.indexOf(f);
      const c = el('input', { type: 'checkbox', checked: sel, 'aria-label': t('mt.cf.n.' + f), 'data-mt-field': f, onchange: () => setFields(l, c.checked ? [...on, f] : on.filter((x) => x !== f)) });
      const mv = (d) => { const n = on.slice(); [n[i], n[i + d]] = [n[i + d], n[i]]; setFields(l, n); };
      return el('div', { className: 'cv-row', 'data-mt-frow': f },
        el('label', { className: 'cv-check', style: 'margin:0;flex:1' }, c, t('mt.cf.n.' + f)),
        el('button', { type: 'button', className: 'btn-icon-cc', 'aria-label': t('mt.ed.up', { f: t('mt.cf.n.' + f) }), 'data-mt-up': f, disabled: !sel || i === 0, onclick: () => mv(-1) }, el('i', { className: 'bi bi-arrow-up', 'aria-hidden': 'true' })),
        el('button', { type: 'button', className: 'btn-icon-cc', 'aria-label': t('mt.ed.down', { f: t('mt.cf.n.' + f) }), 'data-mt-down': f, disabled: !sel || i === on.length - 1, onclick: () => mv(1) }, el('i', { className: 'bi bi-arrow-down', 'aria-hidden': 'true' })));
    });
    const modeSel = el('select', { className: 'cv-select', 'data-mt-e-mode': '', 'aria-label': t('mt.o.bmode') }, el('option', { value: 'bearing', selected: l.mode !== 'azimuth' }, t('mt.o.bmode.bearing')), el('option', { value: 'azimuth', selected: l.mode === 'azimuth' }, t('mt.o.bmode.azimuth')));
    modeSel.addEventListener('change', () => edit(t('mt.undo.fields'), (A) => { const x = A.find((y) => y.id === l.id); if (x) x.mode = modeSel.value; }));
    const flip = el('input', { type: 'checkbox', checked: !!l.flip, 'data-mt-e-flip': '', onchange: () => edit(t('mt.undo.fields'), (A) => { const x = A.find((y) => y.id === l.id); if (x) { if (flip.checked) x.flip = true; else delete x.flip; } }) });
    return el('fieldset', { className: 'cv-checks', 'data-mt-editor': l.id },
      el('legend', { className: 'cv-note' }, t('mt.ed.title', { kind: t('mt.lb.kind.' + l.kind) })),
      el('p', { className: 'cv-note', style: 'margin:0' }, t('mt.ed.lede')),
      el('div', { className: 'cv-row', style: 'flex-wrap:wrap' }, ...presets.map(([id, key]) => btn(t(key), () => setFields(l, (l.kind === 'curve' ? PRESETS.curve : PRESETS.line)[id]), 'data-mt-preset-' + id))),
      ...rows,
      el('div', { className: 'cv-row' }, el('label', {}, t('mt.o.bmode')), modeSel),
      el('label', { className: 'cv-check' }, flip, t('mt.ed.flip')),
      el('p', { className: 'cv-note', style: 'margin:0' }, t('mt.ed.kept')),
      el('div', { className: 'cv-row' }, btn(t('mt.ed.done'), () => { editId = null; renderLabels(); }, 'data-mt-ed-done')));
  }

  function renderLabels() {
    if (!lWin || !lWin.dlg.isConnected) return;
    const L = labels(), E = env();
    const check = (key, label) => { const id = 'mt-o-' + key; const c = el('input', { type: 'checkbox', id, checked: !!opts[key], 'data-mt-opt': key, onchange: () => { opts[key] = c.checked; save('mt.labels', opts); } }); return el('label', { className: 'cv-check', for: id }, c, label); };
    const numBox = (key, label, lo, hi) => {
      const id = 'mt-o-' + key, i = el('input', { type: 'text', className: 'cv-input', id, value: String(opts[key]), inputMode: 'decimal', style: 'width:4.5rem', 'data-mt-opt': key });
      i.addEventListener('change', () => { const v = Number(readCommas(i.value.trim())); if (!Number.isFinite(v) || v < lo || v > hi) { i.setAttribute('aria-invalid', 'true'); return; } i.removeAttribute('aria-invalid'); opts[key] = key === 'dec' ? Math.round(v) : v; save('mt.labels', opts); });
      return el('div', { className: 'cv-row' }, el('label', { for: id }, label), i);
    };
    const toggle = (l, key) => {
      const c = el('input', { type: 'checkbox', checked: !!l.show[key], 'aria-label': t('mt.show.' + key), 'data-mt-show': key, onchange: () => edit(t('mt.undo.show'), (A) => { const x = A.find((y) => y.id === l.id); if (x) x.show = { ...x.show, [key]: c.checked }; }) });
      return el('label', { className: 'cv-check', style: 'margin:0' }, c, t('mt.show.short.' + key));
    };
    const flag = (l, key, lbl) => {   // a bearing label's own switches: the distance, and azimuth in place of bearing
      const on = key === 'mode' ? l.mode === 'azimuth' : l.dist !== false;
      const c = el('input', { type: 'checkbox', checked: on, 'aria-label': t(lbl), 'data-mt-flag': key, onchange: () => edit(t('mt.undo.show'), (A) => { const x = A.find((y) => y.id === l.id); if (x) { if (key === 'mode') x.mode = c.checked ? 'azimuth' : 'bearing'; else { x.dist = c.checked; if (x.fields) x.fields = c.checked ? [...x.fields.filter((f) => f !== 'dist'), 'dist'] : x.fields.filter((f) => f !== 'dist'); } } }) });
      return el('label', { className: 'cv-check', style: 'margin:0' }, c, t(lbl));
    };
    const rows = L.map((l, i) => el('tr', { 'data-mt-row': l.id },
      el('td', {}, String(i + 1)), el('td', {}, t('mt.lb.kind.' + l.kind)),
      el('td', {}, el('button', { type: 'button', className: 'cv-linkbtn', 'data-mt-zoom': l.id, onclick: () => zoom(l) }, M.labelLines(l, E).join(' · '))),
      el('td', {}, el('div', { className: 'cv-row', style: 'flex-wrap:wrap' }, ...(l.kind === 'point' ? [toggle(l, 'n'), toggle(l, 'e'), toggle(l, 'z')] : l.kind === 'soe' ? [toggle(l, 'z')] : l.kind === 'bearing' ? [flag(l, 'dist', 'mt.show.dist'), flag(l, 'mode', 'mt.show.az')] : []), ...(l.kind === 'bearing' || l.kind === 'curve' ? [el('button', { type: 'button', className: 'btn-line btn-xs-cc', 'data-mt-edit-label': l.id, onclick: () => { editId = editId === l.id ? null : l.id; renderLabels(); } }, t('mt.ed.edit'))] : []))),
      el('td', {}, el('button', { type: 'button', className: 'cv-x', 'aria-label': t('mt.remove'), 'data-mt-remove': l.id, onclick: () => edit(t('mt.undo.remove'), (A) => { A.splice(A.findIndex((y) => y.id === l.id), 1); }) }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' })))));
    lWin.body.replaceChildren(
      el('p', { className: 'cv-note' }, t('mt.lb.lede')),
      el('div', { className: 'cv-row', style: 'flex-wrap:wrap' },
        btn(t('mt.cmd.label-soe'), () => command('label-soe'), 'data-mt-start-soe'), btn(t('mt.cmd.label-point'), () => command('label-point'), 'data-mt-start-point'), btn(t('mt.cmd.label-slope'), () => command('label-slope'), 'data-mt-start-slope'), btn(t('mt.cmd.label-bearing'), () => command('label-bearing'), 'data-mt-start-bearing')),
      el('fieldset', { className: 'cv-checks' }, el('legend', { className: 'cv-note' }, t('mt.lb.newshow')), check('n', t('mt.show.n')), check('e', t('mt.show.e')), check('z', t('mt.show.z')), check('soeZ', t('mt.show.soez'))),
      el('fieldset', { className: 'cv-checks', 'data-mt-brgopts': '' }, el('legend', { className: 'cv-note' }, t('mt.lb.brg.legend')),
        el('div', { className: 'cv-row' }, el('label', { for: 'mt-o-bmode' }, t('mt.o.bmode')), (() => {
          const sel = el('select', { className: 'cv-select', id: 'mt-o-bmode', 'data-mt-opt': 'bmode' }, el('option', { value: 'bearing', selected: opts.bmode !== 'azimuth' }, t('mt.o.bmode.bearing')), el('option', { value: 'azimuth', selected: opts.bmode === 'azimuth' }, t('mt.o.bmode.azimuth')));
          sel.addEventListener('change', () => { opts.bmode = sel.value; save('mt.labels', opts); });
          return sel;
        })()),
        (() => { const w = check('bdist', t('mt.o.bdist')); w.querySelector('input').addEventListener('change', () => { delete opts.lfields; save('mt.labels', opts); }); return w; })(), check('ball', t('mt.o.ball')), el('p', { className: 'cv-note' }, t('mt.o.bangle', { f: t('mt.o.bangle.' + angleFmt()) }))),
      el('div', { className: 'cv-row', style: 'flex-wrap:wrap;margin:.5rem 0' }, numBox('dec', t('mt.o.dec'), 0, 4), numBox('mm', t('mt.o.mm'), 1, 6)),
      L.length ? el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-mt-table': '' },
        el('thead', {}, el('tr', {}, ...['#', t('mt.c.kind'), t('mt.c.text'), t('mt.c.show'), ''].map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows)))
        : el('p', { className: 'cv-note', 'data-mt-none': '' }, t('mt.lb.none')),
      ...(editId && L.find((x) => x.id === editId) ? [editorBlock(L.find((x) => x.id === editId))] : []));
    lWin.foot.replaceChildren(
      ...(L.length ? [btn(t('mt.lb.clear'), () => edit(t('mt.undo.clear'), (A) => { A.splice(0, A.length); }), 'data-mt-clear')] : []),
      btn(t('mt.close'), () => lWin?.dlg.close(), 'data-mt-done', true));
  }
  function openLabels() {
    if (!lWin || !lWin.dlg.isConnected) { lWin = win('cv-mt-labels', 'mt.lb.title', () => { lWin = null; }, true); }
    renderLabels();
  }
  function zoom(l) {
    const two = l.kind === 'slope' || l.kind === 'bearing' || l.kind === 'curve', h = U() === 'm' ? 40 : 120, cx = two ? (l.x + l.x2) / 2 : l.x, cy = two ? (l.y + l.y2) / 2 : l.y;
    ctx.view.fit({ minX: cx - h * 0.75, maxX: cx + h * 0.75, minY: cy - h / 2, maxY: cy + h / 2 });
  }

  // ------------------------------------------------------------------ the plan: what is being measured
  function overlay(c2d, S, C) {
    const cur = ctx.cursor(), picking = ctx.picking();
    if (!picking && job) job = null;   // Esc ended the pick
    const ink = C.action || '#06c';
    c2d.save();
    const dot = (p) => { const q = S(p.x, p.y); c2d.beginPath(); c2d.arc(q.x, q.y, 4, 0, Math.PI * 2); c2d.fill(); };
    c2d.strokeStyle = ink; c2d.fillStyle = ink; c2d.lineWidth = 1.5;
    const ref = job?.ref || (shown?.kind === 'sta' ? shown.ref : null);
    if (ref) {
      const e = resolve(ref);
      if (e) {
        const pts = e.al ? e.al.polyline(Infinity) : e.pts;
        if (pts.length >= 2) { c2d.globalAlpha = 0.35; c2d.lineWidth = 6; c2d.beginPath(); pts.forEach((p, i) => { const q = S(p.x, p.y); if (i) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); }); if (e.closed) c2d.closePath(); c2d.stroke(); c2d.globalAlpha = 1; c2d.lineWidth = 1.5; }
        const at = job && cur && picking ? cur : shown?.kind === 'sta' ? shown.p : null, so = at ? M.stationOffset(e, at.x, at.y) : null;
        if (so) { const a = S(at.x, at.y), b = S(so.x, so.y); c2d.setLineDash([4, 3]); c2d.beginPath(); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.stroke(); c2d.setLineDash([]); dot(so); dot(at); }
      }
    }
    if (job?.kind === 'lbrg' && cur && picking) {   // the piece a click would label
      const tol = 14 / ctx.view.zoom, hs = M.nearestPiece(pieces(), cur, tol), hc = M.nearestCurve(curves(), cur, tol), hit = hs && hc ? (hc.d < hs.d ? hc : hs) : hs || hc;
      if (hit && isCurve(hit.piece)) {
        const g = hit.piece, a0 = Math.atan2(g.a.y - g.c.y, g.a.x - g.c.x);
        c2d.globalAlpha = 0.45; c2d.lineWidth = 6; c2d.beginPath();
        for (let k = 0; k <= 40; k++) { const th = a0 + g.turn * g.delta * (k / 40), q = S(g.c.x + g.r * Math.cos(th), g.c.y + g.r * Math.sin(th)); if (k) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); }
        c2d.stroke(); c2d.globalAlpha = 1; c2d.lineWidth = 1.5;
      } else if (hit) { const p = S(hit.piece.a.x, hit.piece.a.y), q = S(hit.piece.b.x, hit.piece.b.y); c2d.globalAlpha = 0.45; c2d.lineWidth = 6; c2d.beginPath(); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); c2d.stroke(); c2d.globalAlpha = 1; c2d.lineWidth = 1.5; }
    }
    const a = job?.a || null;
    if (a && cur && picking) {
      const p = S(a.x, a.y), q = S(cur.x, cur.y);
      c2d.setLineDash([6, 4]); c2d.beginPath(); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); c2d.stroke(); c2d.setLineDash([]); dot(a);
      const h = Math.hypot(cur.x - a.x, cur.y - a.y), txt = fixed(h, D()) + ' ' + U();
      c2d.font = '600 12px system-ui, sans-serif'; const w = c2d.measureText(txt).width;
      c2d.fillStyle = C.bg || '#fff'; c2d.fillRect(q.x + 10, q.y + 8, w + 8, 18); c2d.fillStyle = ink; c2d.fillText(txt, q.x + 14, q.y + 21);
    } else if (shown?.kind === 'm3d') {
      const p = S(shown.m.a.x, shown.m.a.y), q = S(shown.m.b.x, shown.m.b.y);
      c2d.setLineDash([6, 4]); c2d.beginPath(); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); c2d.stroke(); c2d.setLineDash([]); dot(shown.m.a); dot(shown.m.b);
    }
    c2d.restore();
  }

  function command(c) {
    switch (c) {
      case 'measure-3d': ctx.setTool('select'); start3d(); return true;
      case 'measure-sta': ctx.setTool('select'); startSta(); return true;
      case 'label-soe': ctx.setTool('select'); startLabelSoe(); return true;
      case 'label-point': ctx.setTool('select'); startLabelPoint(); return true;
      case 'label-slope': ctx.setTool('select'); startLabelSlope(); return true;
      case 'label-bearing': ctx.setTool('select'); startLabelBearing(); return true;
      case 'labels': openLabels(); return true;
      default: return false;
    }
  }
  return {
    command,
    sceneItems: (mm) => (labels().length ? M.labelItems(labels(), env(), mm) : []),
    overlay,
    refreshWindow: () => renderLabels(),
  };
}

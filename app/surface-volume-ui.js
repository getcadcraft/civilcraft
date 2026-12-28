/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-volume-ui.js — Volumes, Between two surfaces (MW.284). The numbers are surface-volume.js (bin/test-civilcraft-volume-1209.mjs); this is the panel and the plan.
 *
 *   createSurfaceVolume(ctx) → { command(c) → handled, open(id?), close(), overlay(c2d, toScreen, C), form(), result() }
 *   ctx = { root, el, project: () => Project, units: () => 'ft' | 'm', say, redraw, planEl, relayout, refocus, download(name, blob), addLines(label, objs, done) → ids }
 *
 * Command `surface-volume` opens the floating panel `[data-sv-panel]`: a base surface and a comparison surface (the existing ground, the proposed ground and every
 * extra surface), an optional outline (the surface boundary, a parcel, a closed feature line), the method (triangle prisms or grid cells, with a cell size you type), shrink and
 * swell, and the result: cut, fill, net, the area of each and the largest depth of cut and height of fill. "Keep as volume surface" stores the definition (one undo step,
 * saved in the project); the volume surface is drawn on the plan colored by depth with a legend and the line of no cut and no fill, optionally with spot depths, and is worked out
 * again whenever either surface changes. It is listed with the other surfaces (extra-surfaces-ui.js). "Save as CSV" writes the table.
 */
import { t } from './i18n.js';
import { fixed, volumeText, areaText, unitOf, readLength } from './units.js';
import { floatPanel } from './float-panel.js';
import * as SV from './surface-volume.js';

const SANS = 'Helvetica, Arial, sans-serif';   // i18n-ignore: a CSS font stack
const CSV_KEYS = Object.keys(SV.CSV_WORDS);

export function createSurfaceVolume(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => ctx.units();
  let dlg = null, fp = null, off = null, heard = null, editId = null, res = null, resBox = null;
  let form = null;
  let crossed = null;   // MW.1224: what the last Keep crossing lines did: { text, ids }
  const words = () => ({ eg: t('sv.eg'), fg: t('sv.fg') });
  const choices = () => P().volChoices(words(), { terrains: true });
  const nameOf = (key) => choices().find((c) => c.key === key)?.name || key;
  const outlines = () => P().volOutlines();
  const outName = (o) => (o.kind === 'boundary' ? t('sv.out.boundary') : o.name);
  const len = (v) => fixed(v, 2) + ' ' + unitOf(U()).short;

  function initForm() {
    const ch = choices(), fg = ch.find((c) => c.key === 'fg'), other = ch.find((c) => c.key !== 'eg');
    form = { base: 'eg', comp: fg ? 'fg' : other ? other.key : '', outline: '', method: 'prism', cell: '', shrink: '', swell: '', name: '', spots: false };
  }
  /** What the form says as a project record; { rec, bad: [field…] }. */
  function recOf() {
    const bad = [];
    let cell = 0;
    if (form.method === 'grid' && form.cell.trim() !== '') { const r = readLength(form.cell, U()); if (r.ok && r.value > 0) cell = r.value; else bad.push('cell'); }
    const pc = (v, hi, f) => { if (String(v).trim() === '') return 0; const n = Number(String(v).replace(',', '.')); if (Number.isFinite(n) && n >= 0 && n <= hi) return n; bad.push(f); return 0; };
    const shrink = pc(form.shrink, 99, 'shrink'), swell = pc(form.swell, 500, 'swell');
    return { rec: { base: form.base, comp: form.comp, ...(form.outline ? { outline: form.outline } : {}), method: form.method, ...(cell ? { cell } : {}), ...(shrink ? { shrink } : {}), ...(swell ? { swell } : {}) }, bad };
  }
  function compute() {
    const { rec } = recOf();
    if (!rec.comp || !rec.base) res = { ok: false, why: 'pick' };
    else if (rec.base === rec.comp) res = { ok: false, why: 'same' };
    else res = P().volCompare(rec);
  }

  // ------------------------------------------------------------------ the table
  function infoOf(r) {
    const u = unitOf(U());
    const words2 = Object.fromEntries(CSV_KEYS.map((k) => [k, t('sv.csv.' + k)]));
    const { rec } = recOf();
    const out = rec.outline ? outlines().find((o) => o.key === rec.outline) : null;
    return { title: form.name.trim() || t('sv.name', { a: nameOf(rec.base), b: nameOf(rec.comp) }), base: nameOf(rec.base), comp: nameOf(rec.comp), outline: out ? outName(out) : t('sv.out.none'),
      method: t('sv.m.' + r.method), unitLen: u.short, unitVol: u.vol, unitArea: u.area, date: new Date().toISOString().slice(0, 10), words: words2 };
  }
  /** Volumes in the unit's report unit (cu yd / cu m) as typed numbers in the CSV: project units cubed are written in the table's own unit column. */
  function csvText(r) {
    const u = unitOf(U());
    const conv = { ...r, cut: r.cut / u.volPer, fill: r.fill / u.volPer, net: r.net / u.volPer, usable: r.usable / u.volPer, netAfterShrink: r.netAfterShrink / u.volPer, loose: r.loose / u.volPer, cutArea: r.cutArea, fillArea: r.fillArea };
    return SV.volumeCsv(conv, infoOf(r));
  }
  function saveCsv() {
    if (!res?.ok) { ctx.say(t('sv.csv.none')); return; }
    const stem = infoOf(res).title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || t('sv.file');
    ctx.download(stem + '.csv', new Blob(['﻿' + csvText(res)], { type: 'text/csv' }));
    ctx.say(t('sv.csv.saved', { name: stem + '.csv' }));
  }

  // ------------------------------------------------------------------ the panel
  const btn = (text, onclick, d = {}, icon = null, cls = 'btn-line btn-sm-cc') => el('button', { type: 'button', className: cls, onclick, ...d }, ...(icon ? [el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' '] : []), text);
  const row = (label, node, id) => el('label', { className: 'cv-curvebar-r cv-sv-row', for: id }, el('span', {}, label), node);
  function select(id, key, opts, on) {
    const s = el('select', { className: 'cv-select', id, ['data-sv-' + id.replace('cv-sv-', '')]: '', 'aria-label': t('sv.f.' + key) }, ...opts.map(([v, text]) => el('option', { value: v, selected: v === form[key] }, text)));
    s.addEventListener('change', () => { form[key] = s.value; on?.(); });
    return s;
  }
  function field(id, key, ph) {
    const i = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', className: 'cv-input', id, ['data-sv-' + key]: '', placeholder: ph || '', 'aria-label': t('sv.f.' + key), style: 'width:7rem', value: form[key] });
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } });
    i.addEventListener('change', () => { form[key] = i.value; refreshResult(); });
    return i;
  }
  function renderResult() {
    if (!resBox) return;
    const u = U(), kids = [];
    const { bad } = recOf();
    if (!res || !res.ok) {
      kids.push(el('p', { className: 'cv-note', 'data-sv-why': res?.why || '' }, t('sv.err.' + (res?.why || 'pick'))));
    } else {
      const net = res.fill - res.cut;
      const dd = (cls, text) => el('dd', { [cls]: '' }, text);
      const rows = [
        [t('cv.ew.cut'), dd('data-sv-cut', volumeText(res.cut, u, 1))],
        [t('cv.ew.fill'), dd('data-sv-fill', volumeText(res.fill, u, 1))],
        [t('cv.ew.net'), dd('data-sv-net', Math.abs(net) < 1e-9 ? volumeText(0, u, 1) : t(net > 0 ? 'cv.ew.net.fill' : 'cv.ew.net.cut', { v: volumeText(Math.abs(net), u, 1) }))],
        [t('sv.cutarea'), dd('data-sv-cutarea', areaText(res.cutArea, u))],
        [t('sv.fillarea'), dd('data-sv-fillarea', areaText(res.fillArea, u))],
        [t('sv.maxcut'), dd('data-sv-maxcut', len(res.maxCut))],
        [t('sv.maxfill'), dd('data-sv-maxfill', len(res.maxFill))],
      ];
      if (res.shrink) rows.push([t('sv.usable', { p: fixed(res.shrink, 1) }), dd('data-sv-usable', volumeText(res.usable, u, 1))], [t('sv.netshrink'), dd('data-sv-netshrink', Math.abs(res.netAfterShrink) < 1e-9 ? volumeText(0, u, 1) : t(res.netAfterShrink > 0 ? 'sv.net.spare' : 'sv.net.short', { v: volumeText(Math.abs(res.netAfterShrink), u, 1) }))]);
      if (res.swell) rows.push([t('sv.loose', { p: fixed(res.swell, 1) }), dd('data-sv-loose', volumeText(res.loose, u, 1))]);
      kids.push(el('dl', { className: 'cv-vol', 'data-sv-result': res.method }, ...rows.flatMap(([a, b]) => [el('dt', {}, a), b])));
      kids.push(el('p', { className: 'cv-note', 'data-sv-methodline': res.method },
        res.method === 'grid' ? t('sv.method.grid', { cell: fixed(res.cell, 3).replace(/\.?0+$/, ''), u: unitOf(u).short, cells: res.cells.toLocaleString('en-US') }) + (res.raised ? ' ' + t('sv.method.raised') : '')
          : t('sv.method.prism', { n: res.count.toLocaleString('en-US') })));
      if (res.truncated) kids.push(el('p', { className: 'cv-note', 'data-sv-truncated': '' }, t('sv.truncated')));
    }
    if (bad.length) kids.push(el('p', { className: 'cv-note', 'data-sv-bad': bad.join(' ') }, t('sv.bad.' + bad[0])));
    resBox.replaceChildren(...kids);
    const keepBtn = dlg?.querySelector('[data-sv-keep]'), csvBtn = dlg?.querySelector('[data-sv-csv]'), upd = dlg?.querySelector('[data-sv-update]');
    for (const b of [keepBtn, csvBtn, upd]) if (b) b.disabled = !res?.ok;
  }
  function refreshResult() { crossed = null; compute(); renderResult(); renderCross(); ctx.redraw(); }
  // MW.1224: the lines where the two surfaces cross, kept as 3D feature lines (a snapshot), one undo step
  function renderCross() {
    const b = dlg?.querySelector('[data-sv-cross]'), box = dlg?.querySelector('[data-sv-crossbox]');
    if (!b || !box) return;
    const grid = form.method === 'grid';
    b.disabled = grid || !res?.ok;
    const have = new Set((P().state.features || []).map((f) => f.id));
    if (crossed && !crossed.ids.every((id) => have.has(id))) crossed = null;
    box.replaceChildren(...(grid ? [el('p', { className: 'cv-note', 'data-sv-crosswhy': '' }, t('sv.cross.grid'))] : crossed ? [el('p', { className: 'cv-note', 'data-sv-crossed': String(crossed.ids.length), role: 'status' }, crossed.text)] : []));
  }
  function keepCrossing() {
    if (!res?.ok || form.method === 'grid') return;
    const { rec } = recOf();
    const lines = SV.crossingLines(res.zero, P().volSurfaceOf(rec.base), P().volSurfaceOf(rec.comp), U() === 'm' ? { tol: 3e-5, off: 3e-3 } : {});
    if (!lines.length) { crossed = { text: t('sv.cross.none'), ids: [] }; ctx.say(crossed.text); renderCross(); return; }
    const name = t('sv.cross.name', { a: nameOf(rec.base), b: nameOf(rec.comp) }).slice(0, 112);
    let total = 0;
    for (const l of lines) total += l.length;
    const text = t('sv.cross.done', { n: lines.length, len: len(total) }) + (lines.split ? ' ' + t('sv.cross.split', { n: lines.split, max: (10000).toLocaleString('en-US') }) : '');
    const ids = ctx.addLines(t('sv.cross.undo'), lines.map((l, i) => ({ name: lines.length > 1 ? name + ' ' + (i + 1) : name, pts: l.pts, closed: l.closed, use: 'off' })), text);
    crossed = { text, ids };
    renderCross();
  }
  function keep() {
    if (!res?.ok) return;
    const { rec } = recOf();
    const name = form.name.trim() || t('sv.name', { a: nameOf(rec.base), b: nameOf(rec.comp) });
    const id = P().addVolSurface(t('sv.undo.keep'), { ...rec, name, ...(form.spots ? { spots: true } : {}) });
    if (!id) { ctx.say(t('sv.keep.full')); return; }
    editId = id; form.name = name;
    ctx.say(t('sv.kept', { name }));
    render();
  }
  function update() {
    if (!editId || !res?.ok) return;
    const { rec } = recOf();
    const name = form.name.trim() || t('sv.name', { a: nameOf(rec.base), b: nameOf(rec.comp) });
    P().setVolSurface(t('sv.undo.update'), editId, { base: rec.base, comp: rec.comp, outline: rec.outline || null, method: rec.method, cell: rec.cell || null, shrink: rec.shrink || null, swell: rec.swell || null, name, spots: form.spots ? true : null });
    ctx.say(t('sv.updated', { name }));
    render();
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-sv-body]');
    const ch = choices(), outs = outlines();
    for (const k of ['base', 'comp']) if (form[k] && !ch.some((c) => c.key === form[k])) form[k] = k === 'base' ? 'eg' : '';
    if (form.outline && !outs.some((o) => o.key === form.outline)) form.outline = '';
    const sOpts = ch.map((c) => [c.key, c.name]);
    const compOpts = [['', t('sv.pick')], ...sOpts];
    resBox = el('div', { 'data-sv-resbox': '' });
    const grid = form.method === 'grid';
    body.replaceChildren(
      el('p', { className: 'cv-note' }, t('sv.lede')),
      row(t('sv.f.base'), select('cv-sv-base', 'base', sOpts, refreshResult), 'cv-sv-base'),
      row(t('sv.f.comp'), select('cv-sv-comp', 'comp', compOpts, refreshResult), 'cv-sv-comp'),
      row(t('sv.f.outline'), select('cv-sv-outline', 'outline', [['', t('sv.out.none')], ...outs.map((o) => [o.key, outName(o)])], refreshResult), 'cv-sv-outline'),
      row(t('sv.f.method'), select('cv-sv-method', 'method', [['prism', t('sv.m.prism')], ['grid', t('sv.m.grid')]], () => { render(); refreshResult(); }), 'cv-sv-method'),
      ...(grid ? [row(t('sv.f.cellu', { u: unitOf(U()).short }), field('cv-sv-cell', 'cell', t('sv.cell.auto')), 'cv-sv-cell')] : []),
      el('div', { className: 'cv-sv-fac' }, row(t('sv.f.shrink'), field('cv-sv-shrink', 'shrink', '0'), 'cv-sv-shrink'), row(t('sv.f.swell'), field('cv-sv-swell', 'swell', '0'), 'cv-sv-swell')),
      el('p', { className: 'cv-note' }, t('sv.factors')),
      resBox,
      row(t('sv.f.name'), (() => { const i = el('input', { type: 'text', className: 'cv-input', id: 'cv-sv-name', 'data-sv-name': '', autocomplete: 'off', 'aria-label': t('sv.f.name'), style: 'width:14rem', maxLength: 120, value: form.name, placeholder: t('sv.name', { a: nameOf(form.base), b: nameOf(form.comp) }) }); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } }); i.addEventListener('change', () => { form.name = i.value; }); return i; })(), 'cv-sv-name'),
      el('label', { className: 'cv-check' }, (() => { const c = el('input', { type: 'checkbox', 'data-sv-spots': '', checked: !!form.spots }); c.addEventListener('change', () => { form.spots = c.checked; if (editId) P().setVolSurface(t('sv.undo.spots'), editId, { spots: c.checked ? true : null }); ctx.redraw(); }); return c; })(), ' ', t('sv.spots')),
      el('div', { className: 'cv-actions' },
        btn(t('sv.keep'), keep, { 'data-sv-keep': '', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sv.keep.title') }, 'bi-layers'),
        ...(editId ? [btn(t('sv.update'), update, { 'data-sv-update': '', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sv.update.title') }, 'bi-arrow-repeat')] : []),
        btn(t('sv.cross.btn'), keepCrossing, { 'data-sv-cross': '', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sv.cross.tip') }, 'bi-bezier2'),
        btn(t('sv.csv'), saveCsv, { 'data-sv-csv': '', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sv.csv.tip') }, 'bi-filetype-csv')),
      el('div', { 'data-sv-crossbox': '' }));
    compute(); renderResult(); renderCross();
    window.bootstrap?.Tooltip && dlg.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: dlg }); } catch { /* none */ } });
  }
  function open(id = null) {
    const p = P();
    if (!form) initForm();
    if (id) {
      const r = p.volSurfaces().find((x) => x.id === id);
      if (r) { editId = id; form = { base: r.base, comp: r.comp, outline: r.outline || '', method: r.method, cell: r.cell ? String(r.cell) : '', shrink: r.shrink ? String(r.shrink) : '', swell: r.swell ? String(r.swell) : '', name: r.name, spots: !!r.spots }; }
    }
    crossed = null;
    if (dlg) { render(); ctx.redraw(); return; }
    const hid = 'cv-sv-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('sv.close'), 'data-sv-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-sv-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('volume-between-surfaces'); } }, t('sv.help'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-sv-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('sv.title')), close), el('div', { className: 'cv-dlg-body', 'data-sv-body': '' }), el('div', { className: 'cv-dlg-foot' }, help)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    hear();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-sv-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('sv.dock.left'), right: t('sv.dock.right'), float: t('sv.dock.float') } });
    render();
    ctx.redraw();
  }
  function hear() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) hear(); const ae = dlg?.ownerDocument.activeElement; if (dlg && (!dlg.contains(ae) || !ae.matches('input, select'))) { if (editId && !P().volSurfaces().some((x) => x.id === editId)) editId = null; render(); } }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; resBox = null; editId = null; res = null; ctx.refocus?.(); ctx.redraw(); }
  function command(c) {
    if (c !== 'surface-volume') return false;
    open();
    return true;
  }

  // ------------------------------------------------------------------ the plan
  const ramp = (k, bd) => {
    if (k < 0) { const f = bd.nc > 1 ? -k / bd.nc : 1; return `hsl(8 70% ${82 - 38 * f}%)`; }
    const f = bd.nf > 1 ? (k + 1) / bd.nf : 1;
    return `hsl(205 65% ${82 - 38 * f}%)`;
  };
  function prep(r) {
    if (r._bd) return r;
    r._bd = SV.bands(r.maxCut, r.maxFill);
    const by = new Map();
    r.pieces.forEach((pc, i) => { let m = 0; for (const v of pc.d) m += v; m /= pc.d.length; const k = SV.bandOf(r._bd, Math.abs(m) < 1e-12 ? 0 : m); (by.get(k) || by.set(k, []).get(k)).push(i); });
    r._by = by;
    return r;
  }
  function spotsOf(r) {
    if (r._spots) return r._spots;
    const list = r.pieces.map((pc) => {
      let a = 0, cx = 0, cy = 0, d = 0; const n = pc.d.length;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += pc.xy[2 * i] * pc.xy[2 * j + 1] - pc.xy[2 * j] * pc.xy[2 * i + 1]; cx += pc.xy[2 * i]; cy += pc.xy[2 * i + 1]; d += pc.d[i]; }
      return { x: cx / n, y: cy / n, d: d / n, a: Math.abs(a) / 2 };
    }).sort((p, q) => q.a - p.a).slice(0, 800);
    return (r._spots = list);
  }
  function drawOne(c2d, S, C, r, rec) {
    prep(r);
    c2d.save();
    c2d.globalAlpha = 0.6;
    for (const [k, idx] of r._by) {
      c2d.fillStyle = ramp(k, r._bd);
      c2d.beginPath();
      for (const i of idx) {
        const xy = r.pieces[i].xy;
        for (let j = 0; j < xy.length; j += 2) { const q = S(xy[j], xy[j + 1]); j ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }
        c2d.closePath();
      }
      c2d.fill();
    }
    c2d.globalAlpha = 1;
    if (r.zero.length) {
      c2d.strokeStyle = C.ink; c2d.lineWidth = 1.5; c2d.setLineDash([6, 4]);
      c2d.beginPath();
      for (const z of r.zero) { const a = S(z[0], z[1]), b = S(z[2], z[3]); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); }
      c2d.stroke(); c2d.setLineDash([]);
    }
    if (rec.spots) {
      c2d.font = '600 11px ' + SANS; c2d.textAlign = 'center'; c2d.textBaseline = 'middle'; c2d.lineWidth = 3; c2d.lineJoin = 'round';
      const taken = new Map(); let n = 0; const cw = c2d.canvas?.clientWidth || 4000, ch = c2d.canvas?.clientHeight || 4000;
      for (const s of spotsOf(r)) {
        if (n >= 160) break;
        const q = S(s.x, s.y);
        if (q.x < 0 || q.y < 0 || q.x > cw || q.y > ch || Math.abs(s.d) < 0.005) continue;
        const gx = Math.floor(q.x / 54), gy = Math.floor(q.y / 22);
        let clash = false;
        for (let a = -1; a <= 1 && !clash; a++) for (let b = -1; b <= 1; b++) { const o = taken.get((gx + a) + ',' + (gy + b)); if (o && Math.abs(o.x - q.x) < 52 && Math.abs(o.y - q.y) < 18) { clash = true; break; } }
        if (clash) continue;
        taken.set(gx + ',' + gy, q); n++;
        const txt = (s.d > 0 ? '+' : '−') + fixed(Math.abs(s.d), 2);
        c2d.strokeStyle = C.bg; c2d.strokeText(txt, q.x, q.y); c2d.fillStyle = C.ink; c2d.fillText(txt, q.x, q.y);
      }
    }
    c2d.restore();
  }
  function legend(c2d, C, r, name) {
    const bd = r._bd, rows = [];
    for (let k = bd.nf - 1; k >= 0; k--) rows.push({ k, text: t('sv.leg.fill', { a: fixed(k * bd.step, 2), b: fixed((k + 1) * bd.step, 2) }) });
    for (let k = -1; k >= -bd.nc; k--) rows.push({ k, text: t('sv.leg.cut', { a: fixed(-(k + 1) * bd.step, 2), b: fixed(-k * bd.step, 2) }) });
    const x = 12, y = 12, w = 190, h = 22 + rows.length * 17 + 20;
    c2d.save();
    c2d.globalAlpha = 0.92; c2d.fillStyle = C.bg; c2d.fillRect(x, y, w, h); c2d.globalAlpha = 1; c2d.strokeStyle = C.ink; c2d.lineWidth = 1; c2d.strokeRect(x + 0.5, y + 0.5, w, h);
    c2d.font = '700 11px ' + SANS; c2d.textAlign = 'left'; c2d.textBaseline = 'middle'; c2d.fillStyle = C.ink;
    c2d.fillText(name.length > 28 ? name.slice(0, 27) + '…' : name, x + 8, y + 12);
    c2d.font = '11px ' + SANS;
    rows.forEach((rw, i) => { const yy = y + 22 + i * 17; c2d.fillStyle = ramp(rw.k, bd); c2d.fillRect(x + 8, yy, 18, 12); c2d.strokeStyle = C.ink; c2d.strokeRect(x + 8.5, yy + 0.5, 18, 12); c2d.fillStyle = C.ink; c2d.fillText(rw.text + ' ' + unitOf(U()).short, x + 34, yy + 6.5); });
    const yz = y + 22 + rows.length * 17 + 4;
    c2d.setLineDash([6, 4]); c2d.beginPath(); c2d.moveTo(x + 8, yz + 6); c2d.lineTo(x + 26, yz + 6); c2d.stroke(); c2d.setLineDash([]);
    c2d.fillText(t('sv.leg.zero'), x + 34, yz + 6);
    c2d.restore();
  }
  function overlay(c2d, S, C) {
    const p = P(), jobs = [];
    for (const r of p.volSurfaces()) {
      if (r.show === false || (dlg && r.id === editId)) continue;
      const out = p.volCompare(r);
      if (out?.ok) jobs.push({ r: out, rec: r, name: r.name });
    }
    if (dlg && res?.ok) jobs.push({ r: res, rec: { spots: form.spots }, name: form.name.trim() || t('sv.name', { a: nameOf(form.base), b: nameOf(form.comp) }) });
    if (!jobs.length) return;
    for (const j of jobs) drawOne(c2d, S, C, j.r, j.rec);
    const top = jobs[jobs.length - 1];
    legend(c2d, C, top.r, top.name);
  }
  /**
   * FX.1093: the kept volume surface for the 3D view's "Volume surface" color: the last one shown (the plan's legend is that one's), with ITS bands (surface-volume.js
   * bands(), the plan's hues), ITS outline as the only place colored, and the plain ground outside. null when none is shown or it cannot be worked out.
   */
  function exact3d() {
    const p = P();
    let rec = null, out = null;
    for (const r of p.volSurfaces()) { if (r.show === false || /^tn/.test(r.base) || /^tn/.test(r.comp)) continue; const o = p.volCompare(r); if (o?.ok) { rec = r; out = o; } }
    if (!rec) return null;
    const bd = SV.bands(out.maxCut, out.maxFill);
    const ol = rec.outline ? p.volOutlines().find((o) => o.key === rec.outline) : null;
    const hex = (k) => {   // the plan's hsl ramp as #rrggbb
      const [h, s, l] = k < 0 ? [8, 0.7, (82 - 38 * (bd.nc > 1 ? -k / bd.nc : 1)) / 100] : [205, 0.65, (82 - 38 * (bd.nf > 1 ? (k + 1) / bd.nf : 1)) / 100];
      const a = s * Math.min(l, 1 - l), f = (n) => { const q = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(q - 3, 9 - q, 1)); };
      return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
    };
    const rgb = (c) => [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255];
    const OUTSIDE = '#d8d8d8', cut = [], fill = [], u = unitOf(U()).short, legend = [];
    for (let j = 1; j <= bd.nc; j++) cut.push(hex(-j));
    for (let j = 1; j <= bd.nf; j++) fill.push(hex(j - 1));
    for (let k = bd.nf - 1; k >= 0; k--) legend.push({ color: hex(k), text: t('sv.leg.fill', { a: fixed(k * bd.step, 2), b: fixed((k + 1) * bd.step, 2) }) + ' ' + u });
    for (let k = -1; k >= -bd.nc; k--) legend.push({ color: hex(k), text: t('sv.leg.cut', { a: fixed(-(k + 1) * bd.step, 2), b: fixed(-k * bd.step, 2) }) + ' ' + u });
    return {
      base: rec.base, comp: rec.comp, name: rec.name, regions: ol ? [ol.poly] : null,
      colorAt: (d) => rgb(d >= 1e8 ? OUTSIDE : hex(SV.bandOf(bd, Math.abs(d) < 1e-12 ? 0 : d))),
      shader: { legend, eps: 1e-12, step: bd.step, nCut: bd.nc, nFill: bd.nf, cut, fill, level: fill[0], outside: OUTSIDE },
    };
  }
  return { command, open, close: shut, overlay, exact3d, form: () => form, result: () => res, csvText: () => (res?.ok ? csvText(res) : '') };
}
